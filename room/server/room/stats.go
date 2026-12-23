package room

import (
	"runtime"
	"sync/atomic"
	"time"

	"marble3.dev/room/physics"
)

// LoopStats is one second of the loop, as it measured itself.
type LoopStats struct {
	// Steps and snapshots per second actually achieved.
	TickRate     float64 `json:"tickRate"`
	SnapshotRate float64 `json:"snapshotRate"`
	// Time in one step: inputs, Bullet, the batch read.
	StepMicrosAvg float64 `json:"stepMicrosAvg"`
	StepMicrosMax float64 `json:"stepMicrosMax"`
	Players       int     `json:"players"`
	Bodies        int     `json:"bodies"`
	Tick          uint64  `json:"tick"`
	// Stalls after which steps were dropped, and bodies put back by the guard, since start.
	Overruns uint64 `json:"overruns"`
	Respawns uint64 `json:"respawns"`
}

// Stats counts what the room does. The atomics are shared with the connections; the rest is the
// loop's and reaches readers through `last`.
type Stats struct {
	started time.Time
	last    atomic.Pointer[LoopStats]
	tickNow atomic.Uint64

	Connections      atomic.Int64
	BytesOut         atomic.Uint64
	MessagesOut      atomic.Uint64
	SnapshotsDropped atomic.Uint64
	InputsIn         atomic.Uint64
	RateLimited      atomic.Uint64
	Malformed        atomic.Uint64
	Rejected         atomic.Uint64

	windowStart time.Time
	steps       int
	snapshots   int
	stepTotal   time.Duration
	stepMax     time.Duration
	overruns    uint64
	respawns    uint64
}

func newStats() *Stats {
	s := &Stats{started: time.Now()}
	s.last.Store(&LoopStats{})
	return s
}

func (s *Stats) resetWindow(now time.Time) {
	s.windowStart, s.steps, s.snapshots, s.stepTotal, s.stepMax = now, 0, 0, 0, 0
}

func (s *Stats) stepped(took time.Duration) {
	s.steps++
	s.stepTotal += took
	s.stepMax = max(s.stepMax, took)
}

func (s *Stats) publish(now time.Time, tick uint64, players, bodies int) {
	elapsed := now.Sub(s.windowStart).Seconds()
	if elapsed <= 0 || s.steps == 0 {
		return
	}
	s.last.Store(&LoopStats{
		TickRate:      float64(s.steps) / elapsed,
		SnapshotRate:  float64(s.snapshots) / elapsed,
		StepMicrosAvg: float64(s.stepTotal.Microseconds()) / float64(s.steps),
		StepMicrosMax: float64(s.stepMax.Microseconds()),
		Players:       players,
		Bodies:        bodies,
		Tick:          tick,
		Overruns:      s.overruns,
		Respawns:      s.respawns,
	})
	s.resetWindow(now)
}

// Report is the body of /stats.
type Report struct {
	UptimeSeconds float64   `json:"uptimeSeconds"`
	Bullet        string    `json:"bullet"`
	Config        Config    `json:"config"`
	Loop          LoopStats `json:"loop"`
	Connections   int64     `json:"connections"`
	BytesOut      uint64    `json:"bytesOut"`
	MessagesOut   uint64    `json:"messagesOut"`
	// Snapshots replaced before a slow client was sent them.
	SnapshotsDropped uint64 `json:"snapshotsDropped"`
	InputsIn         uint64 `json:"inputsIn"`
	RateLimited      uint64 `json:"rateLimited"`
	Malformed        uint64 `json:"malformed"`
	Rejected         uint64 `json:"rejected"`
	HeapBytes        uint64 `json:"heapBytes"`
	SysBytes         uint64 `json:"sysBytes"`
	Goroutines       int    `json:"goroutines"`
}

func (r *Room) Report() Report {
	var mem runtime.MemStats
	runtime.ReadMemStats(&mem)
	s := r.stats
	loop := *s.last.Load()
	if s.Connections.Load() == 0 {
		loop.TickRate, loop.SnapshotRate, loop.Players = 0, 0, 0 // the loop is parked: no ticks to report
	}
	return Report{
		UptimeSeconds:    time.Since(s.started).Seconds(),
		Bullet:           physics.BulletVersion(),
		Config:           r.cfg,
		Loop:             loop,
		Connections:      s.Connections.Load(),
		BytesOut:         s.BytesOut.Load(),
		MessagesOut:      s.MessagesOut.Load(),
		SnapshotsDropped: s.SnapshotsDropped.Load(),
		InputsIn:         s.InputsIn.Load(),
		RateLimited:      s.RateLimited.Load(),
		Malformed:        s.Malformed.Load(),
		Rejected:         s.Rejected.Load(),
		HeapBytes:        mem.HeapAlloc,
		SysBytes:         mem.Sys,
		Goroutines:       runtime.NumGoroutine(),
	}
}
