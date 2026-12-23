package room

import (
	"context"
	"encoding/json"
	"math"
	"net"
	"net/http"
	"strconv"
	"sync"
	"sync/atomic"
	"time"

	"github.com/coder/websocket"
)

const (
	// The largest frame a client may send; an input is about 60 bytes.
	maxFrame = 512
	// Messages a client may send per second, and in one burst. The page sends 30 inputs a second.
	inputRate  = 90
	inputBurst = 90
	// Messages over the rate are dropped; this many dropped ends the connection.
	floodLimit = 2000
	// Frames that are not a known message, before the connection ends.
	malformedLimit = 8
	// Lifecycle messages waiting for a client. One that fills it is too slow to keep in step.
	eventQueue = 64
	// The page pings every two seconds, so silence this long is a dead connection.
	readTimeout  = 30 * time.Second
	writeTimeout = 5 * time.Second
	joinTimeout  = 2 * time.Second
)

// mailbox holds a player's input between the socket and the loop. It keeps the latest direction
// rather than a list: a direction is a state, and a flood of them only overwrites itself.
type mailbox struct {
	mu   sync.Mutex
	x, z float32
	jump bool
	seq  uint32
	at   time.Time
}

func (m *mailbox) put(x, z float32, jump bool, seq uint32, now time.Time) {
	m.mu.Lock()
	m.x, m.z, m.seq, m.at = x, z, seq, now
	m.jump = m.jump || jump // a jump waits for the next step even if another input follows it
	m.mu.Unlock()
}

func (m *mailbox) take(now time.Time) (x, z float32, jump bool, seq uint32) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if now.Sub(m.at) > inputHold {
		m.x, m.z = 0, 0
	}
	jump, m.jump = m.jump, false
	return m.x, m.z, jump, m.seq
}

// Client is one WebSocket. The loop never waits on it: lifecycle messages go to a bounded queue,
// and of the snapshots only the newest is kept.
type Client struct {
	conn   *websocket.Conn
	stats  *Stats
	input  mailbox
	events chan []byte
	latest atomic.Pointer[[]byte]
	wake   chan struct{}
	done   chan struct{}
	// Closed when the room stops.
	closing <-chan struct{}
	once    sync.Once
	code    websocket.StatusCode
	reason  string

	// The loop's: set when the client has a slot.
	player *player
}

// send queues a message that must arrive. A full queue ends the connection instead of losing it.
func (c *Client) send(msg []byte) {
	select {
	case c.events <- msg:
	default:
		c.finish(closeSlow, "too slow")
	}
}

// offer replaces whatever snapshot the client has not been sent yet.
func (c *Client) offer(msg []byte) {
	if c.latest.Swap(&msg) != nil {
		c.stats.SnapshotsDropped.Add(1)
	}
	select {
	case c.wake <- struct{}{}:
	default:
	}
}

// finish ends the connection with a close code; the first call wins.
func (c *Client) finish(code websocket.StatusCode, reason string) {
	c.once.Do(func() {
		c.code, c.reason = code, reason
		close(c.done)
	})
}

func (c *Client) write(ctx context.Context, msg []byte) bool {
	ctx, cancel := context.WithTimeout(ctx, writeTimeout)
	defer cancel()
	if err := c.conn.Write(ctx, websocket.MessageText, msg); err != nil {
		c.finish(closeSlow, "write failed")
		return false
	}
	c.stats.BytesOut.Add(uint64(len(msg)))
	c.stats.MessagesOut.Add(1)
	return true
}

func (c *Client) flushEvents(ctx context.Context) bool {
	for {
		select {
		case msg := <-c.events:
			if !c.write(ctx, msg) {
				return false
			}
		default:
			return true
		}
	}
}

func (c *Client) writeLoop(ctx context.Context) {
	closing := c.closing
	for {
		select {
		case <-closing:
			closing = nil
			c.finish(websocket.StatusGoingAway, "restarting")
		case <-c.done:
			c.flushEvents(ctx) // the reason it is being closed, such as "full"
			c.conn.Close(c.code, c.reason)
			return
		case msg := <-c.events:
			if !c.write(ctx, msg) {
				continue
			}
		case <-c.wake:
			// Events first: an "add" must reach the page before a snapshot that moves the new ball.
			if !c.flushEvents(ctx) {
				continue
			}
			if msg := c.latest.Swap(nil); msg != nil {
				c.write(ctx, *msg)
			}
		}
	}
}

type bucket struct {
	tokens float64
	last   time.Time
}

func (b *bucket) allow(now time.Time) bool {
	b.tokens = math.Min(inputBurst, b.tokens+now.Sub(b.last).Seconds()*inputRate)
	b.last = now
	if b.tokens < 1 {
		return false
	}
	b.tokens--
	return true
}

func (c *Client) readLoop(ctx context.Context, r *Room) {
	limiter := bucket{tokens: inputBurst, last: time.Now()}
	dropped, malformed := 0, 0
	for {
		readCtx, cancel := context.WithTimeout(ctx, readTimeout)
		kind, data, err := c.conn.Read(readCtx)
		cancel()
		if err != nil {
			return // closed, silent for too long, or a frame over maxFrame
		}
		now := time.Now()
		if !limiter.allow(now) {
			r.stats.RateLimited.Add(1)
			if dropped++; dropped > floodLimit {
				c.finish(websocket.StatusPolicyViolation, "flooding")
				return
			}
			continue
		}
		var m inMessage
		ok := kind == websocket.MessageText && json.Unmarshal(data, &m) == nil
		if ok {
			switch m.T {
			case "in":
				ok = c.steer(m, now)
				r.stats.InputsIn.Add(1)
			case "ping":
				if ok = m.C != nil && !math.IsNaN(*m.C) && !math.IsInf(*m.C, 0); ok {
					c.send([]byte(`{"t":"pong","c":` + strconv.FormatFloat(*m.C, 'f', -1, 64) + `,"k":` + strconv.FormatUint(r.stats.tickNow.Load(), 10) + `}`))
				}
			case "reset":
				select {
				case r.cmds <- command{cmdReset, c}:
				default: // the loop is busy; a reset is not worth waiting for
				}
			default:
				ok = false
			}
		}
		if !ok {
			r.stats.Malformed.Add(1)
			if malformed++; malformed > malformedLimit {
				c.finish(websocket.StatusPolicyViolation, "malformed")
				return
			}
		}
	}
}

// steer validates an input and leaves it for the loop. The message names no body: it can only
// ever move the ball of the connection it came in on.
func (c *Client) steer(m inMessage, now time.Time) bool {
	if math.IsNaN(m.X) || math.IsNaN(m.Z) || math.IsInf(m.X, 0) || math.IsInf(m.Z, 0) {
		return false
	}
	if length := math.Hypot(m.X, m.Z); length > 1 {
		m.X, m.Z = m.X/length, m.Z/length
	}
	c.input.put(float32(m.X), float32(m.Z), m.Jump, m.Seq, now)
	return true
}

func (r *Room) admit(ip string) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	// Twice the slots: room for the connections being told the room is full.
	if r.conns >= 2*r.cfg.MaxPlayers || r.perIP[ip] >= r.cfg.MaxPerIP {
		return false
	}
	r.conns++
	r.perIP[ip]++
	return true
}

func (r *Room) release(ip string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.conns--
	if r.perIP[ip]--; r.perIP[ip] <= 0 {
		delete(r.perIP, ip)
	}
}

// ServeHTTP upgrades a request to the room's WebSocket and serves it until it ends.
func (r *Room) ServeHTTP(w http.ResponseWriter, req *http.Request) {
	ip, _, err := net.SplitHostPort(req.RemoteAddr)
	if err != nil {
		ip = req.RemoteAddr
	}
	select {
	case <-r.done:
		http.Error(w, "restarting", http.StatusServiceUnavailable)
		return
	default:
	}
	if !r.admit(ip) {
		r.stats.Rejected.Add(1)
		http.Error(w, "too many connections", http.StatusServiceUnavailable)
		return
	}
	defer r.release(ip)

	// Without AnyOrigin the library refuses a page from another host: only the room's own page connects.
	conn, err := websocket.Accept(w, req, &websocket.AcceptOptions{InsecureSkipVerify: r.cfg.AnyOrigin})
	if err != nil {
		return
	}
	defer conn.CloseNow()
	conn.SetReadLimit(maxFrame)

	c := &Client{
		conn:    conn,
		stats:   r.stats,
		events:  make(chan []byte, eventQueue),
		wake:    make(chan struct{}, 1),
		done:    make(chan struct{}),
		closing: r.done,
	}
	select {
	case r.cmds <- command{cmdJoin, c}:
	case <-r.done:
		conn.Close(websocket.StatusGoingAway, "restarting")
		return
	case <-time.After(joinTimeout):
		conn.Close(websocket.StatusTryAgainLater, "busy")
		return
	}
	r.stats.Connections.Add(1)
	defer r.stats.Connections.Add(-1)

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	written := make(chan struct{})
	go func() {
		c.writeLoop(ctx)
		close(written)
	}()
	c.readLoop(ctx, r)
	c.finish(websocket.StatusNormalClosure, "")
	select {
	case r.cmds <- command{cmdLeave, c}:
	case <-r.done:
	}
	<-written
}
