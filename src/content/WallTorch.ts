import { BlockId } from './BlockId';

/** The outward normal points from the supporting block toward the torch. */
export function wallTorchForNormal(x: number, z: number): BlockId | null {
  if (x === 1 && z === 0) return BlockId.WallTorchPosX;
  if (x === -1 && z === 0) return BlockId.WallTorchNegX;
  if (z === 1 && x === 0) return BlockId.WallTorchPosZ;
  if (z === -1 && x === 0) return BlockId.WallTorchNegZ;
  return null;
}

export function wallTorchNormal(id: BlockId): [number, number] | null {
  switch (id) {
    case BlockId.WallTorchPosX: return [1, 0];
    case BlockId.WallTorchNegX: return [-1, 0];
    case BlockId.WallTorchPosZ: return [0, 1];
    case BlockId.WallTorchNegZ: return [0, -1];
    default: return null;
  }
}
