// Package room is the one shared world: a loop that owns Bullet and steps it at a fixed rate, and
// the WebSocket clients that feed it inputs and receive snapshots.
package room

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"math"
	"strconv"
	"sync"
	"time"

	"github.com/coder/websocket"

	"marble3.dev/room/physics"
)

type Config struct {
	// Physics steps per second.
	TickRate int
	// Snapshots per second, at most TickRate.
	SnapshotRate int
	// Player slots, at most len(playerColors).
	MaxPlayers int
	// Connections one address may hold: a household shares one.
	MaxPerIP int
	// A player that neither moves nor jumps for this long is disconnected, freeing its slot.
	IdleTimeout time.Duration
	// Accepts a WebSocket from a page served elsewhere, for the Vite dev server.
	AnyOrigin bool
}

func (c Config) withDefaults() Config {
	if c.TickRate <= 0 {
		c.TickRate = 60
	}
	if c.SnapshotRate <= 0 {
		c.SnapshotRate = 20
	}
	c.SnapshotRate = min(c.SnapshotRate, c.TickRate)
	if c.MaxPlayers <= 0 {
		c.MaxPlayers = 8
	}
	c.MaxPlayers = min(c.MaxPlayers, len(playerColors))
	if c.MaxPerIP <= 0 {
		c.MaxPerIP = 4
	}
	if c.IdleTimeout <= 0 {
		c.IdleTimeout = 15 * time.Minute
	}
	return c
}

const (
	// A reset teleports every shared body, so one visitor cannot spam it.
	resetCooldown = 3 * time.Second
	// A direction lasts this long without being repeated: a frozen tab must not keep pushing.
	inputHold = time.Second
	// Lifecycle commands waiting for the loop. Inputs do not queue here: see mailbox.
	commandQueue = 64
)

type commandKind int

const (
	cmdJoin commandKind = iota
	cmdLeave
	cmdReset
)

type command struct {
	kind   commandKind
	client *Client
}

// entity is a body that moves: a shared one from the description, or a player's ball.
type entity struct {
	id   uint32
	body physics.Body
	// Where a reset or a fall out of the world puts it.
	homePos  Vec3
	homeQuat Quat
	// Its state as the last snapshot wrote it; an unchanged body is left out of the next.
	sent []byte
}

type player struct {
	client   *Client
	ent      *entity
	slot     int
	ack      uint32
	active   time.Time
	jumpTick uint64
}

// Room is the world and its players. Everything below `cmds` belongs to the goroutine running
// Run, the only one that calls into Bullet.
type Room struct {
	cfg      Config
	desc     Description
	descJSON []byte
	stats    *Stats
	cmds     chan command
	done     chan struct{}

	mu    sync.Mutex
	conns int
	perIP map[string]int

	world     *physics.World
	ents      []*entity
	handles   []physics.Body
	states    []float32
	awake     []bool
	slots     []*player
	players   int
	nextID    uint32
	tick      uint64
	seq       uint32
	lastReset time.Time
	scratch   []byte
}

func New(cfg Config) (*Room, error) {
	cfg = cfg.withDefaults()
	desc := newDescription(cfg)
	raw, err := json.Marshal(desc)
	if err != nil {
		return nil, err
	}
	r := &Room{
		cfg:      cfg,
		desc:     desc,
		descJSON: raw,
		stats:    newStats(),
		cmds:     make(chan command, commandQueue),
		done:     make(chan struct{}),
		perIP:    map[string]int{},
		world:    physics.NewWorld(desc.Gravity),
		slots:    make([]*player, cfg.MaxPlayers),
	}
	for _, s := range desc.Statics {
		def := bodyDef(s, desc)
		def.Mass = 0
		def.Friction = -1 // static bodies keep Bullet's default, as in the browser engine
		if _, err := r.world.Add(def); err != nil {
			return nil, fmt.Errorf("static %v: %w", s.Pos, err)
		}
	}
	for _, s := range desc.Bodies {
		body, err := r.world.Add(bodyDef(s, desc))
		if err != nil {
			return nil, fmt.Errorf("body %d: %w", s.ID, err)
		}
		r.ents = append(r.ents, &entity{id: s.ID, body: body, homePos: s.Pos, homeQuat: s.Quat})
		r.nextID = max(r.nextID, s.ID)
	}
	r.reindex()
	return r, nil
}

func bodyDef(s Solid, d Description) physics.BodyDef {
	def := physics.BodyDef{
		Shape:      physics.Box,
		Half:       Vec3{s.Size[0] / 2, s.Size[1] / 2, s.Size[2] / 2},
		Mass:       s.Mass,
		Pos:        s.Pos,
		Quat:       s.Quat,
		Friction:   d.Friction,
		LinDamping: d.LinDamping,
		AngDamping: d.AngDamping,
	}
	if s.Kind == "ball" {
		def.Shape = physics.Sphere
		def.Half = Vec3{s.Size[0], 0, 0}
	}
	return def
}

// DescriptionJSON is the body of /world.json.
func (r *Room) DescriptionJSON() []byte { return r.descJSON }

// Run steps the world until ctx ends. While nobody is connected it does not tick at all.
func (r *Room) Run(ctx context.Context) {
	defer close(r.done)
	defer r.world.Close()
	step := time.Second / time.Duration(r.cfg.TickRate)
	timer := time.NewTimer(time.Hour)
	timer.Stop()
	next := time.Now()
	for {
		if r.players == 0 {
			select {
			case <-ctx.Done():
				return
			case c := <-r.cmds:
				r.handle(c)
			}
			next = time.Now()
			r.stats.resetWindow(next)
			continue
		}
		if wait := time.Until(next); wait > 0 {
			timer.Reset(wait)
			select {
			case <-ctx.Done():
				return // closing `done` tells every connection
			case c := <-r.cmds:
				timer.Stop()
				r.handle(c)
				continue
			case <-timer.C:
			}
		}
	drain:
		for range commandQueue {
			select {
			case c := <-r.cmds:
				r.handle(c)
			default:
				break drain
			}
		}
		if r.players == 0 {
			continue
		}
		r.step(next)
		next = next.Add(step)
		// After a stall, drop the missed steps: replaying them would stall the next ones too.
		if time.Since(next) > 5*step {
			r.stats.overruns++
			next = time.Now()
		}
	}
}

func (r *Room) handle(c command) {
	switch c.kind {
	case cmdJoin:
		r.join(c.client)
	case cmdLeave:
		r.leave(c.client)
	case cmdReset:
		if c.client.player == nil || time.Since(r.lastReset) < resetCooldown {
			return
		}
		r.lastReset = time.Now()
		r.resetBodies()
		r.broadcast([]byte(`{"t":"reset","k":`+strconv.FormatUint(r.tick, 10)+`}`), nil)
	}
}

func (r *Room) join(c *Client) {
	slot := -1
	for i, p := range r.slots {
		if p == nil {
			slot = i
			break
		}
	}
	if slot < 0 {
		r.stats.Rejected.Add(1)
		c.send([]byte(`{"t":"full"}`))
		c.finish(closeFull, "room full")
		return
	}
	rules := r.desc.Player
	spawn := r.desc.Spawns[slot]
	body, err := r.world.Add(bodyDef(Solid{Kind: "ball", Size: Vec3{rules.Radius}, Pos: spawn, Quat: identity, Mass: rules.Mass}, r.desc))
	if err != nil {
		c.finish(websocket.StatusInternalError, "no body")
		return
	}
	// Ids are never reused, so a late message about a ball that left cannot land on a new one.
	r.nextID++
	e := &entity{id: r.nextID, body: body, homePos: spawn, homeQuat: identity}
	p := &player{client: c, ent: e, slot: slot, active: time.Now()}
	c.player = p
	r.slots[slot] = p
	r.players++
	r.ents = append(r.ents, e)
	r.reindex()

	add := []byte(`{"t":"add","id":` + strconv.FormatUint(uint64(e.id), 10) + `,"slot":` + strconv.Itoa(slot) +
		`,"k":` + strconv.FormatUint(r.tick, 10) + `,"s":[`)
	add = appendState(add, r.state(len(r.ents)-1))
	r.broadcast(append(add, "]}"...), c)
	c.send(r.welcome(p))
}

// welcome is a late joiner's whole picture: who it is, who else is here, and every moving body.
func (r *Room) welcome(p *player) []byte {
	b := []byte(`{"t":"welcome","you":` + strconv.FormatUint(uint64(p.ent.id), 10) + `,"slot":` + strconv.Itoa(p.slot) +
		`,"world":"` + r.desc.Version + `","k":` + strconv.FormatUint(r.tick, 10) + `,"players":[`)
	first := true
	for _, other := range r.slots {
		if other == nil {
			continue
		}
		if !first {
			b = append(b, ',')
		}
		first = false
		b = append(b, `{"id":`+strconv.FormatUint(uint64(other.ent.id), 10)+`,"slot":`+strconv.Itoa(other.slot)+`}`...)
	}
	b = append(b, `],"b":[`...)
	for i, e := range r.ents {
		if i > 0 {
			b = append(b, ',')
		}
		b = appendBody(b, e.id, r.state(i))
	}
	return append(b, "]}"...)
}

func (r *Room) leave(c *Client) {
	p := c.player
	if p == nil {
		return // it never had a slot
	}
	c.player = nil
	r.world.Remove(p.ent.body)
	for i, e := range r.ents {
		if e == p.ent {
			r.ents = append(r.ents[:i], r.ents[i+1:]...)
			break
		}
	}
	r.slots[p.slot] = nil
	r.players--
	r.reindex()
	r.broadcast([]byte(`{"t":"del","id":`+strconv.FormatUint(uint64(p.ent.id), 10)+`}`), nil)
	if r.players == 0 {
		r.resetBodies() // the next visitor finds the world as built
	}
}

func (r *Room) resetBodies() {
	for _, e := range r.ents {
		r.world.SetPose(e.body, e.homePos, e.homeQuat)
		e.sent = nil
	}
	r.read()
}

func (r *Room) broadcast(msg []byte, except *Client) {
	for _, p := range r.slots {
		if p != nil && p.client != except {
			p.client.send(msg)
		}
	}
}

// reindex rebuilds the handle list the batch read takes, after the set of bodies changed.
func (r *Room) reindex() {
	r.handles = r.handles[:0]
	for _, e := range r.ents {
		r.handles = append(r.handles, e.body)
	}
	r.states = make([]float32, len(r.ents)*physics.StateFloats)
	r.awake = make([]bool, len(r.ents))
	r.read()
}

func (r *Room) read() { r.world.Read(r.handles, r.states, r.awake) }

func (r *Room) state(i int) []float32 {
	return r.states[i*physics.StateFloats : (i+1)*physics.StateFloats]
}

func (r *Room) step(now time.Time) {
	began := time.Now()
	for i, e := range r.ents {
		if p := r.playerOf(e); p != nil {
			r.drive(p, r.state(i), now)
		}
	}
	r.world.Step(1 / float32(r.cfg.TickRate))
	r.read()
	r.guard()
	r.tick++
	r.stats.tickNow.Store(r.tick)
	r.stats.stepped(time.Since(began))

	tickRate, snapRate := uint64(r.cfg.TickRate), uint64(r.cfg.SnapshotRate)
	if r.tick*snapRate/tickRate != (r.tick-1)*snapRate/tickRate {
		r.snapshot()
	}
	if r.tick%tickRate == 0 {
		for _, p := range r.slots {
			if p != nil && now.Sub(p.active) > r.cfg.IdleTimeout {
				p.client.finish(closeIdle, "idle")
			}
		}
		r.stats.publish(time.Now(), r.tick, r.players, r.world.BodyCount())
	}
}

func (r *Room) playerOf(e *entity) *player {
	for _, p := range r.slots {
		if p != nil && p.ent == e {
			return p
		}
	}
	return nil
}

// drive turns a player's held input into a push on its own ball, and on nothing else.
func (r *Room) drive(p *player, state []float32, now time.Time) {
	x, z, jump, seq := p.client.input.take(now)
	p.ack = seq
	rules := r.desc.Player
	vx, vz := state[7], state[9]
	grounded := r.world.Grounded(p.ent.body)
	var force, impulse Vec3
	if x != 0 || z != 0 {
		p.active = now
		accel := rules.Accel * rules.Mass
		if !grounded {
			accel *= rules.AirControl
		}
		// At full speed along the held direction the push stops; steering away still works.
		length := float32(math.Hypot(float64(x), float64(z)))
		if (vx*x+vz*z)/length < rules.MaxSpeed {
			force = Vec3{x * accel, 0, z * accel}
		}
	} else if grounded {
		force = Vec3{-vx * rules.Brake * rules.Mass, 0, -vz * rules.Brake * rules.Mass}
	}
	if jump {
		p.active = now
		if grounded && r.tick-p.jumpTick > uint64(r.cfg.TickRate)/4 {
			impulse[1] = rules.Jump * rules.Mass
			p.jumpTick = r.tick
		}
	}
	if force != (Vec3{}) || impulse != (Vec3{}) {
		r.world.Push(p.ent.body, force, impulse)
	}
}

// guard puts back any body whose state is not a number or that left the arena, so one bad
// contact cannot poison every snapshot after it.
func (r *Room) guard() {
	limit := r.desc.Arena + 10
	moved := false
	for i, e := range r.ents {
		s := r.state(i)
		bad := s[1] < -10 || s[1] > 100 || s[0] < -limit || s[0] > limit || s[2] < -limit || s[2] > limit
		for _, v := range s {
			if v != v || math.IsInf(float64(v), 0) {
				bad = true
			}
		}
		if bad {
			r.world.SetPose(e.body, e.homePos, e.homeQuat)
			e.sent = nil
			r.stats.respawns++
			moved = true
		}
	}
	if moved {
		r.read()
	}
}

// snapshot encodes the bodies once and hands each player its copy, with that player's input ack.
func (r *Room) snapshot() {
	r.seq++
	full := r.seq%uint32(r.cfg.SnapshotRate) == 0
	b := append(r.scratch[:0], '[')
	for i, e := range r.ents {
		start := len(b)
		if start > 1 {
			b = append(b, ',')
		}
		mark := len(b)
		b = appendBody(b, e.id, r.state(i))
		if !full && bytes.Equal(b[mark:], e.sent) {
			b = b[:start]
			continue
		}
		e.sent = append(e.sent[:0], b[mark:]...)
	}
	b = append(b, ']')
	r.scratch = b

	head := `{"t":"s","n":` + strconv.FormatUint(uint64(r.seq), 10) + `,"k":` + strconv.FormatUint(r.tick, 10)
	if full {
		head += `,"f":1`
	}
	head += `,"ack":`
	for _, p := range r.slots {
		if p == nil {
			continue
		}
		msg := make([]byte, 0, len(head)+len(b)+24)
		msg = append(msg, head...)
		msg = strconv.AppendUint(msg, uint64(p.ack), 10)
		msg = append(msg, `,"b":`...)
		msg = append(msg, b...)
		p.client.offer(append(msg, '}'))
	}
	r.stats.snapshots++
}
