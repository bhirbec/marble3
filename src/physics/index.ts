/* `marble3/physics`: where a game's world is simulated.

   provider.ts   the contract an `FPS` drives, and the error for what a provider cannot do
   local.ts      LocalPhysics: Bullet on this page, the default
   remote/       RemotePhysics: a room simulates the world, this page draws it
   world.ts      the Bullet world itself, raycasts into it, entity ids on shapes */

export * from './world';
export { UnsupportedPhysicsError, localWorld, type ContactCallback, type PhysicsHost, type PhysicsProvider } from './provider';
export { LocalPhysics } from './local';
export {
  RemotePhysics,
  type RemoteBody,
  type RemoteItem,
  type RemotePhysicsEvents,
  type RemotePhysicsOptions,
  type RemotePlayer,
  type RoomDescription,
  type RoomStatus,
  type TerrainChange,
  type TokenStorage,
} from './remote';
