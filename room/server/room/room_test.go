package room

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/coder/websocket"
)

type message struct {
	T       string      `json:"t"`
	You     uint32      `json:"you"`
	Slot    int         `json:"slot"`
	World   string      `json:"world"`
	ID      uint32      `json:"id"`
	N       uint32      `json:"n"`
	K       uint64      `json:"k"`
	Ack     uint32      `json:"ack"`
	F       int         `json:"f"`
	C       float64     `json:"c"`
	S       []float64   `json:"s"`
	B       [][]float64 `json:"b"`
	Players []struct {
		ID   uint32 `json:"id"`
		Slot int    `json:"slot"`
	} `json:"players"`
}

func startRoom(t *testing.T, cfg Config) (*Room, string) {
	t.Helper()
	r, err := New(cfg)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	go r.Run(ctx)
	srv := httptest.NewServer(r)
	t.Cleanup(func() {
		cancel()
		<-r.done
		srv.Close()
	})
	return r, "ws" + strings.TrimPrefix(srv.URL, "http")
}

// player is a test's connection: it keeps every message and the latest state of every body.
type testPlayer struct {
	t       *testing.T
	conn    *websocket.Conn
	msgs    chan message
	welcome message

	mu     sync.Mutex
	states map[uint32][]float64
	closed error
}

func dial(t *testing.T, url string) *testPlayer {
	t.Helper()
	p, err := tryDial(t, url, nil)
	if err != nil {
		t.Fatal(err)
	}
	p.welcome = p.wait("welcome")
	return p
}

func tryDial(t *testing.T, url string, header http.Header) (*testPlayer, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	conn, _, err := websocket.Dial(ctx, url, &websocket.DialOptions{HTTPHeader: header})
	if err != nil {
		return nil, err
	}
	conn.SetReadLimit(1 << 20)
	p := &testPlayer{t: t, conn: conn, msgs: make(chan message, 8192), states: map[uint32][]float64{}}
	t.Cleanup(func() { conn.CloseNow() })
	go func() {
		for {
			_, data, err := conn.Read(context.Background())
			if err != nil {
				p.mu.Lock()
				p.closed = err
				p.mu.Unlock()
				close(p.msgs)
				return
			}
			var m message
			if err := json.Unmarshal(data, &m); err != nil {
				panic(fmt.Sprintf("the server sent %q: %v", data, err))
			}
			p.mu.Lock()
			for _, b := range m.B {
				p.states[uint32(b[0])] = b[1:]
			}
			if m.T == "add" {
				p.states[m.ID] = m.S
			}
			p.mu.Unlock()
			p.msgs <- m
		}
	}()
	return p, nil
}

func (p *testPlayer) send(format string, args ...any) {
	p.t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	if err := p.conn.Write(ctx, websocket.MessageText, []byte(fmt.Sprintf(format, args...))); err != nil {
		p.t.Fatalf("send: %v", err)
	}
}

// wait returns the next message of a kind, skipping the others.
func (p *testPlayer) wait(kind string) message {
	p.t.Helper()
	deadline := time.After(5 * time.Second)
	for {
		select {
		case m, ok := <-p.msgs:
			if !ok {
				p.t.Fatalf("closed while waiting for %q: %v", kind, p.closeErr())
			}
			if m.T == kind {
				return m
			}
		case <-deadline:
			p.t.Fatalf("no %q in 5 s", kind)
		}
	}
}

// collect returns what arrives in the next d.
func (p *testPlayer) collect(d time.Duration) []message {
	var out []message
	deadline := time.After(d)
	for {
		select {
		case m, ok := <-p.msgs:
			if !ok {
				return out
			}
			out = append(out, m)
		case <-deadline:
			return out
		}
	}
}

func (p *testPlayer) state(id uint32) []float64 {
	p.mu.Lock()
	defer p.mu.Unlock()
	return append([]float64(nil), p.states[id]...)
}

func (p *testPlayer) closeErr() error {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.closed
}

// waitClosed returns the close code the server ended the connection with.
func (p *testPlayer) waitClosed() websocket.StatusCode {
	p.t.Helper()
	deadline := time.After(8 * time.Second)
	for {
		select {
		case _, ok := <-p.msgs:
			if !ok {
				return websocket.CloseStatus(p.closeErr())
			}
		case <-deadline:
			p.t.Fatal("still connected after 8 s")
		}
	}
}

func eventually(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for deadline := time.Now().Add(5 * time.Second); time.Now().Before(deadline); time.Sleep(10 * time.Millisecond) {
		if ok() {
			return
		}
	}
	t.Fatalf("never: %s", what)
}

func dist(a, b []float64) float64 {
	return math.Sqrt((a[0]-b[0])*(a[0]-b[0]) + (a[1]-b[1])*(a[1]-b[1]) + (a[2]-b[2])*(a[2]-b[2]))
}

func TestWelcomeCarriesIdentityAndEveryBody(t *testing.T) {
	r, url := startRoom(t, Config{})
	a := dial(t, url)
	w := a.welcome
	if w.You == 0 || w.Slot != 0 || w.World != r.desc.Version {
		t.Fatalf("welcome: you=%d slot=%d world=%q", w.You, w.Slot, w.World)
	}
	if len(w.Players) != 1 || w.Players[0].ID != w.You {
		t.Fatalf("players: %+v", w.Players)
	}
	if len(w.B) != len(r.desc.Bodies)+1 {
		t.Fatalf("%d bodies in the welcome, want the %d shared ones and the ball", len(w.B), len(r.desc.Bodies))
	}
	seen := map[uint32]bool{}
	for _, b := range w.B {
		if len(b) != 14 {
			t.Fatalf("a body of %d numbers", len(b))
		}
		seen[uint32(b[0])] = true
	}
	for _, s := range r.desc.Bodies {
		if !seen[s.ID] {
			t.Fatalf("shared body %d is not in the welcome", s.ID)
		}
	}
	spawn := r.desc.Spawns[0]
	if d := dist(a.state(w.You), []float64{float64(spawn[0]), float64(spawn[1]), float64(spawn[2])}); d > 0.01 {
		t.Fatalf("the ball starts %v from its spawn", d)
	}
}

func TestLateJoinerGetsTheCurrentState(t *testing.T) {
	r, url := startRoom(t, Config{})
	a := dial(t, url)
	// Roll the first ball away from its spawn before anyone else arrives.
	spawn := a.state(a.welcome.You)
	for i := 0; i < 30; i++ {
		a.send(`{"t":"in","seq":%d,"x":1,"z":0}`, i+1)
		time.Sleep(20 * time.Millisecond)
	}
	eventually(t, "the first ball moved", func() bool { return dist(a.state(a.welcome.You), spawn) > 1 })

	b := dial(t, url)
	if len(b.welcome.Players) != 2 || b.welcome.Slot != 1 || b.welcome.You == a.welcome.You {
		t.Fatalf("second welcome: %+v slot %d", b.welcome.Players, b.welcome.Slot)
	}
	if moved := dist(b.state(a.welcome.You), spawn); moved < 1 {
		t.Fatalf("the late joiner saw the first ball %v from its spawn: the starting state, not the current one", moved)
	}
	if len(b.welcome.B) != len(r.desc.Bodies)+2 {
		t.Fatalf("%d bodies in the second welcome", len(b.welcome.B))
	}

	add := a.wait("add")
	if add.ID != b.welcome.You || add.Slot != 1 || len(add.S) != 13 {
		t.Fatalf("the first player was told %+v", add)
	}
}

func TestAnInputMovesOnlyItsOwnBall(t *testing.T) {
	_, url := startRoom(t, Config{})
	a := dial(t, url)
	b := dial(t, url)
	a.wait("add")
	time.Sleep(700 * time.Millisecond) // both balls land: they start half a unit up
	aStart, bStart := a.state(a.welcome.You), a.state(b.welcome.You)

	// Player A names B's ball every way a message could; none of it is read.
	for i := 0; i < 40; i++ {
		a.send(`{"t":"in","seq":%d,"x":-1,"z":0,"id":%d,"you":%d,"slot":1,"player":%d}`, i+1, b.welcome.You, b.welcome.You, b.welcome.You)
		time.Sleep(20 * time.Millisecond)
	}
	eventually(t, "A's own ball moved", func() bool { return dist(a.state(a.welcome.You), aStart) > 1 })
	if moved := dist(a.state(b.welcome.You), bStart); moved > 0.05 {
		t.Fatalf("B's ball moved %v under A's inputs", moved)
	}
	if a.state(a.welcome.You)[0] > aStart[0] {
		t.Fatal("A's ball went the wrong way")
	}
	eventually(t, "a snapshot acknowledges A's last input", func() bool { return a.wait("s").Ack == 40 })
}

func TestLeavingRemovesTheBall(t *testing.T) {
	r, url := startRoom(t, Config{})
	a := dial(t, url)
	b := dial(t, url)
	a.wait("add")
	bodies := len(r.desc.Statics) + len(r.desc.Bodies)

	b.conn.Close(websocket.StatusNormalClosure, "")
	del := a.wait("del")
	if del.ID != b.welcome.You {
		t.Fatalf("del for %d, want %d", del.ID, b.welcome.You)
	}
	eventually(t, "a full snapshot without the ball", func() bool {
		m := a.wait("s")
		if m.F != 1 {
			return false
		}
		for _, body := range m.B {
			if uint32(body[0]) == b.welcome.You {
				t.Fatal("a snapshot still carries the ball that left")
			}
		}
		return len(m.B) == len(r.desc.Bodies)+1
	})
	eventually(t, "the loop reports one player", func() bool { return r.Report().Loop.Players == 1 })
	if got := r.Report().Loop.Bodies; got != bodies+1 {
		t.Fatalf("%d bodies in the world, want %d", got, bodies+1)
	}

	// Reconnecting is joining again: the freed slot, and an id never used before.
	again := dial(t, url)
	if again.welcome.Slot != 1 || again.welcome.You <= b.welcome.You {
		t.Fatalf("rejoined as id %d in slot %d", again.welcome.You, again.welcome.Slot)
	}
}

func TestAnEmptyRoomGoesBackToItsStartingLayout(t *testing.T) {
	r, url := startRoom(t, Config{})
	a := dial(t, url)
	crate := r.desc.Bodies[0]
	home := []float64{float64(crate.Pos[0]), float64(crate.Pos[1]), float64(crate.Pos[2])}
	// Ram the pyramid: slot 0 starts at +z, the pyramid stands at -z.
	for i := 0; i < 150; i++ {
		a.send(`{"t":"in","seq":%d,"x":%v,"z":-1}`, i+1, float64(crate.Pos[0])/10)
		time.Sleep(20 * time.Millisecond)
	}
	eventually(t, "a crate was knocked", func() bool { return dist(a.state(crate.ID), home) > 0.2 })

	// A reset puts it back while someone is still here, and tells them so.
	a.send(`{"t":"reset"}`)
	a.wait("reset")
	eventually(t, "the crate is home after a reset", func() bool { return dist(a.state(crate.ID), home) < 0.05 })

	for i := 0; i < 150; i++ {
		a.send(`{"t":"in","seq":%d,"x":%v,"z":-1}`, i+200, float64(crate.Pos[0])/10)
		time.Sleep(20 * time.Millisecond)
	}
	eventually(t, "a crate was knocked again", func() bool { return dist(a.state(crate.ID), home) > 0.2 })
	a.conn.Close(websocket.StatusNormalClosure, "")
	eventually(t, "the room is empty", func() bool { return r.Report().Connections == 0 })

	b := dial(t, url)
	if d := dist(b.state(crate.ID), home); d > 0.01 {
		t.Fatalf("the next visitor found the crate %v from home", d)
	}
}

func TestAFullRoomTurnsTheNextOneAway(t *testing.T) {
	_, url := startRoom(t, Config{MaxPlayers: 2})
	a := dial(t, url)
	dial(t, url)
	c, err := tryDial(t, url, nil)
	if err != nil {
		t.Fatal(err)
	}
	c.wait("full")
	if code := c.waitClosed(); code != closeFull {
		t.Fatalf("closed with %d, want %d", code, closeFull)
	}
	a.wait("s") // the room carries on
}

func TestConnectionsPerAddressAreCapped(t *testing.T) {
	_, url := startRoom(t, Config{MaxPerIP: 2})
	dial(t, url)
	dial(t, url)
	if _, err := tryDial(t, url, nil); err == nil || !strings.Contains(err.Error(), "503") {
		t.Fatalf("a third connection from one address: %v", err)
	}
}

func TestAPageFromAnotherSiteCannotConnect(t *testing.T) {
	_, url := startRoom(t, Config{})
	if _, err := tryDial(t, url, http.Header{"Origin": {"https://elsewhere.example"}}); err == nil || !strings.Contains(err.Error(), "403") {
		t.Fatalf("a cross-site WebSocket: %v", err)
	}
	_, open := startRoom(t, Config{AnyOrigin: true})
	if _, err := tryDial(t, open, http.Header{"Origin": {"http://localhost:5199"}}); err != nil {
		t.Fatalf("with AnyOrigin: %v", err)
	}
}

func TestSnapshotsAreSequencedAndPacedApartFromPhysics(t *testing.T) {
	r, url := startRoom(t, Config{TickRate: 60, SnapshotRate: 20})
	a := dial(t, url)
	a.wait("s")
	began := time.Now()
	msgs := a.collect(3 * time.Second)
	elapsed := time.Since(began).Seconds()

	var snaps []message
	full := 0
	for _, m := range msgs {
		if m.T == "s" {
			snaps = append(snaps, m)
			if m.F == 1 {
				full++
				if len(m.B) != len(r.desc.Bodies)+1 {
					t.Fatalf("a full snapshot of %d bodies", len(m.B))
				}
			}
		}
	}
	for i := 1; i < len(snaps); i++ {
		if snaps[i].N != snaps[i-1].N+1 || snaps[i].K != snaps[i-1].K+3 {
			t.Fatalf("snapshot %d at tick %d follows %d at tick %d", snaps[i].N, snaps[i].K, snaps[i-1].N, snaps[i-1].K)
		}
	}
	// Generous: the suite shares the machine.
	if rate := float64(len(snaps)) / elapsed; rate < 14 || rate > 24 {
		t.Fatalf("%.1f snapshots a second, want 20", rate)
	}
	if full < 2 || full > 4 {
		t.Fatalf("%d full snapshots in 3 s, want one a second", full)
	}
	eventually(t, "the loop measured itself", func() bool { return r.Report().Loop.TickRate > 0 })
	if loop := r.Report().Loop; loop.TickRate < 45 || loop.TickRate > 66 {
		t.Fatalf("the loop reports %.1f steps a second, want 60", loop.TickRate)
	}
	// At rest a snapshot names no body: the description and the bodies are not resent.
	last := snaps[len(snaps)-1]
	if last.F != 1 && len(last.B) != 0 {
		t.Fatalf("a snapshot of a world at rest carries %d bodies", len(last.B))
	}
}

func TestMalformedInputIsCountedThenCutOff(t *testing.T) {
	r, url := startRoom(t, Config{})
	a := dial(t, url)
	b := dial(t, url)
	start := b.state(b.welcome.You)

	for _, bad := range []string{
		`not json`,
		`{"t":"in","x":1e999,"z":0}`,
		`{"t":"in","x":"left"}`,
		`{"t":"teleport","id":1,"pos":[0,50,0]}`,
		`[]`,
		`{"t":"ping"}`,
	} {
		b.send("%s", bad)
	}
	eventually(t, "six malformed frames counted", func() bool { return r.Report().Malformed == 6 })
	b.send(`{"t":"ping","c":12.5}`)
	if pong := b.wait("pong"); pong.C != 12.5 {
		t.Fatalf("pong: %+v", pong)
	}
	time.Sleep(200 * time.Millisecond)
	for _, v := range b.state(b.welcome.You) {
		if math.IsNaN(v) || math.IsInf(v, 0) {
			t.Fatalf("a bad input reached the ball: %v", b.state(b.welcome.You))
		}
	}
	// Across the floor only: the ball is still dropping onto it from its spawn.
	if now := b.state(b.welcome.You); math.Hypot(now[0]-start[0], now[2]-start[2]) > 0.05 {
		t.Fatalf("malformed inputs moved the ball from %v to %v", start[:3], now[:3])
	}

	for i := 0; i < malformedLimit; i++ {
		b.send(`junk`)
	}
	if code := b.waitClosed(); code != websocket.StatusPolicyViolation {
		t.Fatalf("closed with %d, want a policy violation", code)
	}
	a.wait("del")
	a.wait("s") // everyone else carries on
}

func TestAnOversizedFrameEndsOnlyThatConnection(t *testing.T) {
	_, url := startRoom(t, Config{})
	a := dial(t, url)
	b := dial(t, url)
	b.send(`{"t":"in","pad":"%s"}`, strings.Repeat("x", 2*maxFrame))
	if code := b.waitClosed(); code != websocket.StatusMessageTooBig {
		t.Fatalf("closed with %d, want message too big", code)
	}
	a.wait("del")
	a.wait("s")
}

func TestAFloodIsDroppedWithoutSlowingTheRoom(t *testing.T) {
	r, url := startRoom(t, Config{})
	a := dial(t, url)
	b := dial(t, url)
	a.wait("add")

	stop := make(chan struct{})
	flooded := make(chan int)
	go func() {
		n := 0
		for {
			select {
			case <-stop:
				flooded <- n
				return
			default:
			}
			ctx, cancel := context.WithTimeout(context.Background(), time.Second)
			err := b.conn.Write(ctx, websocket.MessageText, []byte(`{"t":"in","seq":1,"x":1,"z":1}`))
			cancel()
			if err != nil {
				flooded <- n
				return
			}
			n++
		}
	}()
	a.collect(200 * time.Millisecond)
	began := time.Now()
	msgs := a.collect(2 * time.Second)
	elapsed := time.Since(began).Seconds()
	close(stop)
	sent := <-flooded

	snaps := 0
	for _, m := range msgs {
		if m.T == "s" {
			snaps++
		}
	}
	// The allowance is 90 a second; five times that over the window is a flood on any machine.
	if sent < 1000 {
		t.Skipf("only %d frames sent: not a flood on this machine", sent)
	}
	if rate := float64(snaps) / elapsed; rate < 14 {
		t.Fatalf("under a flood of %d frames the other player got %.1f snapshots a second", sent, rate)
	}
	report := r.Report()
	if report.RateLimited == 0 || report.InputsIn > uint64(inputBurst+inputRate*4) {
		t.Fatalf("flood of %d: %d inputs accepted, %d dropped", sent, report.InputsIn, report.RateLimited)
	}
}

func TestAPlayerThatDoesNotMoveIsDisconnected(t *testing.T) {
	_, url := startRoom(t, Config{IdleTimeout: 300 * time.Millisecond})
	a := dial(t, url)
	if code := a.waitClosed(); code != closeIdle {
		t.Fatalf("closed with %d, want %d", code, closeIdle)
	}
}

// A client that stops reading costs the room one snapshot and a bounded queue, whatever it misses.
func TestASlowClientHoldsOneSnapshotAndABoundedQueue(t *testing.T) {
	stats := newStats()
	c := &Client{stats: stats, events: make(chan []byte, eventQueue), wake: make(chan struct{}, 1), done: make(chan struct{})}
	for i := 0; i < 1000; i++ {
		c.offer([]byte(fmt.Sprintf(`{"n":%d}`, i)))
	}
	if kept := string(*c.latest.Load()); kept != `{"n":999}` {
		t.Fatalf("kept %s, want the newest", kept)
	}
	if dropped := stats.SnapshotsDropped.Load(); dropped != 999 {
		t.Fatalf("%d snapshots dropped, want 999", dropped)
	}
	if len(c.wake) != 1 {
		t.Fatal("the writer was not woken exactly once")
	}

	for i := 0; i < eventQueue; i++ {
		c.send([]byte(`{}`))
	}
	select {
	case <-c.done:
		t.Fatal("ended before its queue was full")
	default:
	}
	c.send([]byte(`{}`))
	<-c.done
	if c.code != closeSlow {
		t.Fatalf("ended with %d, want %d", c.code, closeSlow)
	}
}

func TestAConnectionThatNeverReadsDoesNotStallTheOthers(t *testing.T) {
	_, url := startRoom(t, Config{})
	a := dial(t, url)
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	stuck, _, err := websocket.Dial(ctx, url, nil) // joins, then never reads a frame
	if err != nil {
		t.Fatal(err)
	}
	defer stuck.CloseNow()
	a.wait("add")
	began := time.Now()
	snaps := 0
	for _, m := range a.collect(2 * time.Second) {
		if m.T == "s" {
			snaps++
		}
	}
	if rate := float64(snaps) / time.Since(began).Seconds(); rate < 14 {
		t.Fatalf("%.1f snapshots a second beside a connection that reads nothing", rate)
	}
}

func TestInputMailboxKeepsTheLatestAndExpires(t *testing.T) {
	var m mailbox
	now := time.Now()
	m.put(1, 0, true, 1, now)
	m.put(0, 1, false, 2, now)
	x, z, jump, seq := m.take(now)
	if x != 0 || z != 1 || !jump || seq != 2 {
		t.Fatalf("took x=%v z=%v jump=%v seq=%d", x, z, jump, seq)
	}
	if _, _, jump, _ = m.take(now); jump {
		t.Fatal("one jump was taken twice")
	}
	if x, z, _, _ = m.take(now.Add(inputHold + time.Millisecond)); x != 0 || z != 0 {
		t.Fatal("a direction outlived its hold")
	}
}

// Twenty simulated seconds of two players charging about, stepped by hand: every state stays a
// number, nothing sinks into the floor and nothing leaves the arena.
func TestTheWorldStaysSaneUnderPlay(t *testing.T) {
	r, err := New(Config{})
	if err != nil {
		t.Fatal(err)
	}
	defer r.world.Close()
	var clients []*Client
	for i := 0; i < 2; i++ {
		c := &Client{stats: r.stats, events: make(chan []byte, 1<<16), wake: make(chan struct{}, 1), done: make(chan struct{})}
		r.join(c)
		clients = append(clients, c)
	}
	// The lowest a body's centre can rest: a ball's radius, half a box's smallest side.
	floorOf := map[uint32]float32{}
	for _, s := range r.desc.Bodies {
		floorOf[s.ID] = s.Size[0]
		if s.Kind == "box" {
			floorOf[s.ID] = min(s.Size[0], s.Size[1], s.Size[2]) / 2
		}
	}
	now := time.Now()
	for step := 0; step < 60*20; step++ {
		now = now.Add(time.Second / 60)
		for i, c := range clients {
			// Each ball charges at one shared body after another, jumping as it goes.
			target := r.desc.Bodies[(step/150+i*7)%len(r.desc.Bodies)].Pos
			at := r.state(len(r.desc.Bodies) + i)
			c.input.put(target[0]-at[0], target[2]-at[2], step%45 == 0, uint32(step), now)
		}
		r.step(now)
		for i, e := range r.ents {
			s := r.state(i)
			for _, v := range s {
				if v != v || math.IsInf(float64(v), 0) {
					t.Fatalf("step %d: body %d is %v", step, e.id, s)
				}
			}
			low, known := floorOf[e.id]
			if !known {
				low = r.desc.Player.Radius
			}
			// One step of travel at the fastest a body lands here, as in the bridge's own test.
			if s[1] < low-0.2 {
				t.Fatalf("step %d: body %d is at y=%v, below the floor", step, e.id, s[1])
			}
			if edge := r.desc.Arena + 0.2; s[0] < -edge || s[0] > edge || s[2] < -edge || s[2] > edge {
				t.Fatalf("step %d: body %d is outside the walls at %v", step, e.id, s[:3])
			}
		}
	}
	if r.stats.respawns != 0 {
		t.Fatalf("the guard had to put %d bodies back", r.stats.respawns)
	}
	moved := 0
	for i, e := range r.ents {
		if s := r.state(i); math.Hypot(float64(s[0]-e.homePos[0]), float64(s[2]-e.homePos[2])) > 0.5 {
			moved++
		}
	}
	if moved < 4 {
		t.Fatalf("only %d bodies moved: the players did not interact with the world", moved)
	}
}

func TestTheGuardPutsBackABodyThatLeftTheWorld(t *testing.T) {
	r, err := New(Config{})
	if err != nil {
		t.Fatal(err)
	}
	defer r.world.Close()
	e := r.ents[0]
	r.world.SetPose(e.body, Vec3{0, -50, 0}, identity)
	r.read()
	r.guard()
	if s := r.state(0); s[1] != e.homePos[1] || r.stats.respawns != 1 {
		t.Fatalf("after the guard: y=%v, %d respawns", s[1], r.stats.respawns)
	}
}

func TestNumbersAreWrittenCompactly(t *testing.T) {
	for v, want := range map[float32]string{0: "0", -0.0001: "0", 1.5: "1.5", -12.3456: "-12.346", 3: "3", float32(math.NaN()): "0", float32(math.Inf(1)): "0"} {
		if got := string(appendFixed(nil, v, 3)); got != want {
			t.Errorf("%v written %q, want %q", v, got, want)
		}
	}
	var m []float64
	body := appendBody(nil, 7, []float32{1, 2, 3, 0, 0, 0, 1, 0.5, 0, 0, 0, 0, 0})
	if err := json.Unmarshal(body, &m); err != nil || len(m) != 14 || m[0] != 7 || m[8] != 0.5 {
		t.Fatalf("%s: %v", body, err)
	}
}

func TestClosingTheRoomEndsItsConnections(t *testing.T) {
	r, err := New(Config{})
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	go r.Run(ctx)
	srv := httptest.NewServer(r)
	defer srv.Close()
	a := dial(t, "ws"+strings.TrimPrefix(srv.URL, "http"))
	cancel()
	if code := a.waitClosed(); code != websocket.StatusGoingAway {
		t.Fatalf("closed with %d, want going away", code)
	}
	<-r.done
	if _, err := tryDial(t, "ws"+strings.TrimPrefix(srv.URL, "http"), nil); err == nil {
		t.Fatal(errors.New("a stopped room accepted a connection"))
	}
}
