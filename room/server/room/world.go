package room

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"math"
)

type Vec3 = [3]float32
type Quat = [4]float32

// Solid is one box or ball of the world, described once for both sides: the server gives it a
// body, the browser a mesh.
type Solid struct {
	// Set on the bodies that move; snapshots name them by it.
	ID   uint32 `json:"id,omitempty"`
	Kind string `json:"kind"` // "box" or "ball"
	// A box's width, height and depth; a ball's radius first.
	Size  Vec3    `json:"size"`
	Pos   Vec3    `json:"pos"`
	Quat  Quat    `json:"quat"`
	Mass  float32 `json:"mass"`
	Color string  `json:"color"`
}

// PlayerRules is how a player's ball is built and driven. The browser's local mode drives its ball
// by the same numbers.
type PlayerRules struct {
	Radius float32 `json:"radius"`
	Mass   float32 `json:"mass"`
	// Acceleration a held direction gives, in units/s².
	Accel float32 `json:"accel"`
	// The share of Accel left in the air.
	AirControl float32 `json:"airControl"`
	// No push in a direction the ball already moves this fast in.
	MaxSpeed float32 `json:"maxSpeed"`
	// Take-off speed of a jump.
	Jump float32 `json:"jump"`
	// How fast a ball on the ground slows with no direction held, per second.
	Brake float32 `json:"brake"`
}

// Description is the world as /world.json serves it: everything that does not change while the
// server runs, so no snapshot has to carry it.
type Description struct {
	// A digest of the rest. The welcome repeats it, so a page built from an older world reloads.
	Version string  `json:"version"`
	Gravity float32 `json:"gravity"`
	// Physics steps and snapshots per second.
	Tick int `json:"tick"`
	Snap int `json:"snap"`
	// Friction and damping of every moving body, the browser engine's defaults.
	Friction   float32 `json:"friction"`
	LinDamping float32 `json:"linDamping"`
	AngDamping float32 `json:"angDamping"`
	// Half the side of the floor.
	Arena   float32     `json:"arena"`
	Statics []Solid     `json:"statics"`
	Bodies  []Solid     `json:"bodies"`
	Player  PlayerRules `json:"player"`
	// Where each player slot starts, and its colour.
	Spawns []Vec3   `json:"spawns"`
	Colors []string `json:"colors"`
}

var identity = Quat{0, 0, 0, 1}

func aboutX(angle float64) Quat {
	return Quat{float32(math.Sin(angle / 2)), 0, 0, float32(math.Cos(angle / 2))}
}

// playerColors has one entry per slot, so it also caps the players a room can be configured for.
var playerColors = []string{"#3d8bff", "#ff5d5d", "#ffc53d", "#3ecf8e", "#b57bff", "#ff8a3d", "#38d6d6", "#ff6fb5"}

// newDescription builds the demo world: a walled floor, a ramp onto a deck, a pyramid of crates
// to knock over and three big light balls to push around.
func newDescription(cfg Config) Description {
	const arena = 16
	const wall = 3.0
	d := Description{
		Gravity:    -10,
		Tick:       cfg.TickRate,
		Snap:       cfg.SnapshotRate,
		Friction:   0.8,
		LinDamping: 0.05,
		AngDamping: 0.2,
		Arena:      arena,
		Player:     PlayerRules{Radius: 0.5, Mass: 2, Accel: 22, AirControl: 0.3, MaxSpeed: 9, Jump: 6.5, Brake: 4},
		Colors:     playerColors[:cfg.MaxPlayers],
	}

	static := func(size, pos Vec3, quat Quat, color string) {
		d.Statics = append(d.Statics, Solid{Kind: "box", Size: size, Pos: pos, Quat: quat, Color: color})
	}
	static(Vec3{2 * arena, 1, 2 * arena}, Vec3{0, -0.5, 0}, identity, "#5d8f6a")
	for _, side := range []float32{-1, 1} {
		static(Vec3{2*arena + 2, wall, 1}, Vec3{0, wall / 2, side * (arena + 0.5)}, identity, "#d9d2c3")
		static(Vec3{1, wall, 2 * arena}, Vec3{side * (arena + 0.5), wall / 2, 0}, identity, "#d9d2c3")
	}
	// A deck in one corner and the ramp that climbs onto it: 2 up over 7 along.
	static(Vec3{6, 2, 6}, Vec3{arena - 3, 1, -arena + 3}, identity, "#8fa3b8")
	rise := math.Atan2(2, 7)
	length := float32(math.Hypot(2, 7))
	static(Vec3{4, 0.4, length}, Vec3{arena - 3, 1 - 0.2*float32(math.Cos(rise)), -arena + 9.5 - 0.2*float32(math.Sin(rise))}, aboutX(rise), "#8fa3b8")

	id := uint32(0)
	moving := func(kind string, size, pos Vec3, mass float32, color string) {
		id++
		d.Bodies = append(d.Bodies, Solid{ID: id, Kind: kind, Size: size, Pos: pos, Quat: identity, Mass: mass, Color: color})
	}
	// A pyramid of crates, four at the base.
	for row := 0; row < 4; row++ {
		for i := 0; i < 4-row; i++ {
			x := -1.5 + float32(row)*0.5 + float32(i)
			moving("box", Vec3{1, 1, 1}, Vec3{x, 0.5 + float32(row), -6}, 1, "#c9955a")
		}
	}
	// Between the spawn directions, so none starts between a player's camera and its ball.
	for i, deg := range []float64{112.5, 202.5, 292.5} {
		a := deg * math.Pi / 180
		moving("ball", Vec3{1, 0, 0}, Vec3{float32(8 * math.Sin(a)), 1, float32(8 * math.Cos(a))}, 0.6, []string{"#f2f2f2", "#ffd166", "#ef476f"}[i])
	}
	moving("box", Vec3{1.4, 1.4, 1.4}, Vec3{arena - 3, 2.7, -arena + 3}, 1.5, "#7a5cff")

	// Player slots start on a ring around the centre.
	for i := 0; i < cfg.MaxPlayers; i++ {
		a := 2 * math.Pi * float64(i) / float64(cfg.MaxPlayers)
		d.Spawns = append(d.Spawns, Vec3{float32(4 * math.Sin(a)), d.Player.Radius + 0.5, float32(4 * math.Cos(a))})
	}

	raw, _ := json.Marshal(d)
	sum := sha256.Sum256(raw)
	d.Version = hex.EncodeToString(sum[:6])
	return d
}
