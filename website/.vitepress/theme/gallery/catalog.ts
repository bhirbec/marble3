import type { MountExample } from '../../../demos/example';

const modules = import.meta.glob<{ mount: MountExample }>('../../../demos/*/index.ts');

export const loadExample = async (id: string): Promise<MountExample> => {
  const load = modules[`../../../demos/${id}/index.ts`];
  if (!load) throw new Error(`no example "${id}"`);
  return (await load()).mount;
};
