export type BrushType = 'raise' | 'lower' | 'smooth' | 'flatten'

export interface BrushSettings {
  type: BrushType
  radius: number
  strength: number
  falloff: number
  flattenHeight: number
}

export interface PerlinSettings {
  seed: number
  scale: number
  octaves: number
  persistence: number
  lacunarity: number
}

export interface TerrainSettings {
  size: number
  heightScale: number
  wireframe: boolean
}

export type ColliderType = 'box' | 'sphere'

export interface Collider {
  id: string
  type: ColliderType
  position: { x: number; y: number; z: number }
  size?: { x: number; y: number; z: number }
  radius?: number
  color: string
}

export interface LODSettings {
  enabled: boolean
  distances: number[]
  showWireframe: boolean
}
