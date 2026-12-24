/* The whole C surface the Go server sees of Bullet: a world, its bodies by integer handle, one
   fixed step, and a batch read of what moved. Nothing here is thread-safe; the room's loop is the
   only caller. */
#ifndef M3_BRIDGE_H
#define M3_BRIDGE_H

#ifdef __cplusplus
extern "C" {
#endif

typedef struct m3_world m3_world;

enum { M3_BOX = 0, M3_SPHERE = 1 };

/* Floats per body in m3_world_read: position xyz, rotation xyzw, linear velocity xyz, angular
   velocity xyz. */
#define M3_STATE_FLOATS 13

typedef struct {
  int shape;      /* M3_BOX or M3_SPHERE */
  float half[3];  /* box half extents; a sphere's radius in half[0] */
  float mass;     /* 0 makes the body static */
  float pos[3];
  float quat[4];  /* x y z w */
  float friction; /* below 0 keeps Bullet's default */
  float restitution;
  float lin_damping;
  float ang_damping;
} m3_body_def;

m3_world* m3_world_create(float gravity_y);
void m3_world_destroy(m3_world* w);

/* Returns the body's handle, or -1 for a definition Bullet cannot take. */
int m3_body_add(m3_world* w, const m3_body_def* def);
void m3_body_remove(m3_world* w, int body);
/* Teleports the body and stops it. */
void m3_body_set_pose(m3_world* w, int body, const float* pos, const float* quat);
/* A force that lasts the next step, and an impulse applied now; either may be NULL. */
void m3_body_push(m3_world* w, int body, const float* force, const float* impulse);
/* Whether something holds the body up: a contact whose normal points mostly upward. */
int m3_body_grounded(m3_world* w, int body);

/* Advances the world by exactly one step of dt seconds. */
void m3_world_step(m3_world* w, float dt);
/* Writes M3_STATE_FLOATS floats per body into out, and into active whether Bullet still simulates
   it (0 once it sleeps). An unknown handle reads as zeros. */
void m3_world_read(m3_world* w, const int* bodies, int n, float* out, unsigned char* active);
int m3_world_body_count(m3_world* w);

const char* m3_bullet_version(void);

#ifdef __cplusplus
}
#endif

#endif
