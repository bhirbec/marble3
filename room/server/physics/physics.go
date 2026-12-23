// Package physics is the Go side of the Bullet bridge: a World of rigid bodies stepped at a fixed
// rate. It is not safe for concurrent use; the room's loop is the one caller.
package physics

/*
#cgo CXXFLAGS: -I${SRCDIR}/../third_party/bullet3/src -std=c++17 -O2 -DNDEBUG -w
#cgo LDFLAGS: -lm
#include "bridge.h"
*/
import "C"

import (
	"errors"
	"unsafe"
)

// StateFloats is how many floats Read writes per body: position xyz, rotation xyzw, linear
// velocity xyz, angular velocity xyz.
const StateFloats = C.M3_STATE_FLOATS

type Shape int32

const (
	Box    Shape = C.M3_BOX
	Sphere Shape = C.M3_SPHERE
)

// Body is a handle the bridge gave out. Handles of removed bodies are reused.
type Body int32

type BodyDef struct {
	Shape Shape
	// Half extents of a box; a sphere's radius in Half[0].
	Half [3]float32
	// 0 makes the body static.
	Mass float32
	Pos  [3]float32
	// x y z w.
	Quat [4]float32
	// Below 0 keeps Bullet's default.
	Friction    float32
	Restitution float32
	LinDamping  float32
	AngDamping  float32
}

type World struct {
	w *C.m3_world
}

// BulletVersion is the version of the Bullet the binary was built with.
func BulletVersion() string { return C.GoString(C.m3_bullet_version()) }

func NewWorld(gravityY float32) *World {
	return &World{w: C.m3_world_create(C.float(gravityY))}
}

// Close frees the world and every body left in it.
func (w *World) Close() {
	C.m3_world_destroy(w.w)
	w.w = nil
}

func (w *World) Add(def BodyDef) (Body, error) {
	c := C.m3_body_def{
		shape:       C.int(def.Shape),
		mass:        C.float(def.Mass),
		friction:    C.float(def.Friction),
		restitution: C.float(def.Restitution),
		lin_damping: C.float(def.LinDamping),
		ang_damping: C.float(def.AngDamping),
	}
	for i, v := range def.Half {
		c.half[i] = C.float(v)
	}
	for i, v := range def.Pos {
		c.pos[i] = C.float(v)
	}
	for i, v := range def.Quat {
		c.quat[i] = C.float(v)
	}
	handle := C.m3_body_add(w.w, &c)
	if handle < 0 {
		return -1, errors.New("physics: body definition refused")
	}
	return Body(handle), nil
}

func (w *World) Remove(b Body) { C.m3_body_remove(w.w, C.int(b)) }

// SetPose teleports a body and stops it.
func (w *World) SetPose(b Body, pos [3]float32, quat [4]float32) {
	C.m3_body_set_pose(w.w, C.int(b), (*C.float)(unsafe.Pointer(&pos[0])), (*C.float)(unsafe.Pointer(&quat[0])))
}

// Push applies a force for the next step and an impulse now.
func (w *World) Push(b Body, force, impulse [3]float32) {
	C.m3_body_push(w.w, C.int(b), (*C.float)(unsafe.Pointer(&force[0])), (*C.float)(unsafe.Pointer(&impulse[0])))
}

// Grounded reports whether a contact holds the body up.
func (w *World) Grounded(b Body) bool { return C.m3_body_grounded(w.w, C.int(b)) != 0 }

// Step advances the world by exactly one step of dt seconds.
func (w *World) Step(dt float32) { C.m3_world_step(w.w, C.float(dt)) }

// Read writes StateFloats floats per body into out, and into active whether Bullet still
// simulates it. out and active must be long enough for bodies.
func (w *World) Read(bodies []Body, out []float32, active []bool) {
	if len(bodies) == 0 {
		return
	}
	_ = out[len(bodies)*StateFloats-1]
	_ = active[len(bodies)-1]
	C.m3_world_read(w.w, (*C.int)(unsafe.Pointer(&bodies[0])), C.int(len(bodies)),
		(*C.float)(unsafe.Pointer(&out[0])), (*C.uchar)(unsafe.Pointer(&active[0])))
}

func (w *World) BodyCount() int { return int(C.m3_world_body_count(w.w)) }
