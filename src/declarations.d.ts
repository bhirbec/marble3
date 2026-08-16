// Vite resolves unknown asset types to their emitted URL, so these modules are strings.
declare module '*.gltf' {
  const content: string;
  export default content;
}

declare module '*.glb' {
  const content: string;
  export default content;
}

declare module '*.fbx' {
  const content: string;
  export default content;
}
