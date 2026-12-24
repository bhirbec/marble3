#include "bridge.h"

#include <cmath>
#include <cstdio>
#include <vector>

#include "btBulletDynamicsCommon.h"

namespace {

struct Body {
  btRigidBody* body = nullptr;
  btCollisionShape* shape = nullptr;
  btMotionState* motion = nullptr;
};

bool finite(const float* v, int n) {
  for (int i = 0; i < n; i++) {
    if (!std::isfinite(v[i])) return false;
  }
  return true;
}

}  // namespace

struct m3_world {
  btDefaultCollisionConfiguration config;
  btCollisionDispatcher dispatcher;
  btDbvtBroadphase broadphase;
  btSequentialImpulseConstraintSolver solver;
  btDiscreteDynamicsWorld world;
  std::vector<Body> bodies;
  std::vector<int> spare;  // handles of removed bodies, reused by the next add
  int count = 0;

  m3_world() : dispatcher(&config), world(&dispatcher, &broadphase, &solver, &config) {}

  Body* get(int handle) {
    if (handle < 0 || handle >= (int)bodies.size() || !bodies[handle].body) return nullptr;
    return &bodies[handle];
  }
};

extern "C" {

m3_world* m3_world_create(float gravity_y) {
  m3_world* w = new m3_world();
  w->world.setGravity(btVector3(0, gravity_y, 0));
  return w;
}

void m3_world_destroy(m3_world* w) {
  if (!w) return;
  for (int i = 0; i < (int)w->bodies.size(); i++) m3_body_remove(w, i);
  delete w;
}

int m3_body_add(m3_world* w, const m3_body_def* def) {
  if (!finite(def->half, 3) || !finite(def->pos, 3) || !finite(def->quat, 4) || !std::isfinite(def->mass)) return -1;
  if (def->mass < 0 || def->half[0] <= 0) return -1;

  btCollisionShape* shape;
  if (def->shape == M3_SPHERE) {
    shape = new btSphereShape(def->half[0]);
  } else if (def->shape == M3_BOX && def->half[1] > 0 && def->half[2] > 0) {
    shape = new btBoxShape(btVector3(def->half[0], def->half[1], def->half[2]));
  } else {
    return -1;
  }
  // As the browser engine sets up every body (src/entity/physic.ts), so both sides collide alike.
  shape->setMargin(0.05f);

  btVector3 inertia(0, 0, 0);
  if (def->mass > 0) shape->calculateLocalInertia(def->mass, inertia);
  btTransform start(btQuaternion(def->quat[0], def->quat[1], def->quat[2], def->quat[3]).normalized(),
                    btVector3(def->pos[0], def->pos[1], def->pos[2]));
  btMotionState* motion = new btDefaultMotionState(start);
  btRigidBody::btRigidBodyConstructionInfo info(def->mass, motion, shape, inertia);
  btRigidBody* body = new btRigidBody(info);
  if (def->friction >= 0) body->setFriction(def->friction);
  body->setRestitution(def->restitution);
  if (def->mass > 0) body->setDamping(def->lin_damping, def->ang_damping);
  // The engine's Sphere does the same: Bullet 3's implicit gyroscopic step only adds noise to a ball's spin.
  if (def->shape == M3_SPHERE) body->setFlags(body->getFlags() & ~BT_ENABLE_GYROSCOPIC_FORCE_IMPLICIT_BODY);
  w->world.addRigidBody(body);

  Body entry;
  entry.body = body;
  entry.shape = shape;
  entry.motion = motion;
  w->count++;
  if (!w->spare.empty()) {
    int handle = w->spare.back();
    w->spare.pop_back();
    w->bodies[handle] = entry;
    return handle;
  }
  w->bodies.push_back(entry);
  return (int)w->bodies.size() - 1;
}

void m3_body_remove(m3_world* w, int handle) {
  Body* b = w->get(handle);
  if (!b) return;
  w->world.removeRigidBody(b->body);
  delete b->body;
  delete b->motion;
  delete b->shape;
  *b = Body();
  w->spare.push_back(handle);
  w->count--;
}

void m3_body_set_pose(m3_world* w, int handle, const float* pos, const float* quat) {
  Body* b = w->get(handle);
  if (!b || !finite(pos, 3) || !finite(quat, 4)) return;
  btTransform t(btQuaternion(quat[0], quat[1], quat[2], quat[3]).normalized(), btVector3(pos[0], pos[1], pos[2]));
  b->body->setWorldTransform(t);
  b->body->setInterpolationWorldTransform(t);
  b->motion->setWorldTransform(t);
  b->body->setLinearVelocity(btVector3(0, 0, 0));
  b->body->setAngularVelocity(btVector3(0, 0, 0));
  b->body->clearForces();
  b->body->activate(true);
}

void m3_body_push(m3_world* w, int handle, const float* force, const float* impulse) {
  Body* b = w->get(handle);
  if (!b) return;
  if (force && finite(force, 3)) b->body->applyCentralForce(btVector3(force[0], force[1], force[2]));
  if (impulse && finite(impulse, 3)) b->body->applyCentralImpulse(btVector3(impulse[0], impulse[1], impulse[2]));
  b->body->activate(true);  // a sleeping body ignores forces
}

int m3_body_grounded(m3_world* w, int handle) {
  Body* b = w->get(handle);
  if (!b) return 0;
  int manifolds = w->dispatcher.getNumManifolds();
  for (int i = 0; i < manifolds; i++) {
    const btPersistentManifold* m = w->dispatcher.getManifoldByIndexInternal(i);
    // The contact normal points from body 1 to body 0.
    btScalar toward = m->getBody0() == b->body ? 1 : m->getBody1() == b->body ? -1 : 0;
    if (toward == 0) continue;
    for (int j = 0; j < m->getNumContacts(); j++) {
      const btManifoldPoint& p = m->getContactPoint(j);
      if (p.getDistance() < 0.05f && p.m_normalWorldOnB.y() * toward > 0.5f) return 1;
    }
  }
  return 0;
}

void m3_world_step(m3_world* w, float dt) {
  // No substeps: with a count, Bullet accumulates time in a float and now and then runs none.
  w->world.stepSimulation(dt, 0);
}

void m3_world_read(m3_world* w, const int* bodies, int n, float* out, unsigned char* active) {
  for (int i = 0; i < n; i++, out += M3_STATE_FLOATS) {
    Body* b = w->get(bodies[i]);
    if (!b) {
      for (int k = 0; k < M3_STATE_FLOATS; k++) out[k] = 0;
      active[i] = 0;
      continue;
    }
    const btTransform& t = b->body->getWorldTransform();
    const btVector3& p = t.getOrigin();
    btQuaternion q = t.getRotation();
    const btVector3& v = b->body->getLinearVelocity();
    const btVector3& a = b->body->getAngularVelocity();
    out[0] = p.x(); out[1] = p.y(); out[2] = p.z();
    out[3] = q.x(); out[4] = q.y(); out[5] = q.z(); out[6] = q.w();
    out[7] = v.x(); out[8] = v.y(); out[9] = v.z();
    out[10] = a.x(); out[11] = a.y(); out[12] = a.z();
    active[i] = b->body->isActive() ? 1 : 0;
  }
}

int m3_world_body_count(m3_world* w) { return w->count; }

const char* m3_bullet_version(void) {
  static char version[16];
  snprintf(version, sizeof version, "%d.%02d", btGetVersion() / 100, btGetVersion() % 100);
  return version;
}

}  // extern "C"
