import { useEffect, useRef, useState, useCallback } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { TerrainData, BrushSettings, PerlinSettings, TerrainSettings, Collider, LODSettings } from './types'
import './App.css'

declare module 'terrain-wasm' {
  export class TerrainData {
    constructor(width: number, height: number)
    get_width(): number
    get_height(): number
    set_height(x: number, y: number, value: number): void
    get_height(x: number, y: number): number
    generate_perlin_noise(seed: number, scale: number, octaves: number, persistence: number, lacunarity: number): void
    brush_raise(center_x: number, center_y: number, radius: number, strength: number, falloff: number): void
    brush_lower(center_x: number, center_y: number, radius: number, strength: number, falloff: number): void
    smooth(center_x: number, center_y: number, radius: number): void
    flatten(center_x: number, center_y: number, radius: number, target_height: number): void
    generate_normals(height_scale: number): Float32Array
    generate_uvs(): Float32Array
    get_vertices(height_scale: number): Float32Array
    get_indices(): Uint32Array
    export_glb(height_scale: number, texture_type: string): Uint8Array
    generate_texture_rgba(texture_type: string): Uint8Array
    to_json(): string
    static from_json(json: string): TerrainData | null
    get_vertices_lod(height_scale: number, lod_level: number): Float32Array
    get_normals_lod(height_scale: number, lod_level: number): Float32Array
    get_uvs_lod(lod_level: number): Float32Array
    get_indices_lod(lod_level: number): Uint32Array
    get_height_bilinear(x: number, y: number, height_scale: number): number
    get_normal_bilinear(x: number, y: number, height_scale: number): Float32Array
    check_point_collision(px: number, py: number, pz: number, height_scale: number, tolerance: number): boolean
    check_sphere_collision(cx: number, cy: number, cz: number, radius: number, height_scale: number): boolean
    check_box_collision(min_x: number, min_y: number, min_z: number, max_x: number, max_y: number, max_z: number, height_scale: number): boolean
    raycast_terrain(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, height_scale: number, max_dist: number): number
    get_max_lod_level(): number
  }
  export default function init(): Promise<void>
}

const App = () => {
  const containerRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<THREE.Scene | null>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null)
  const controlsRef = useRef<OrbitControls | null>(null)
  const terrainMeshRef = useRef<THREE.Mesh | null>(null)
  const terrainDataRef = useRef<TerrainData | null>(null)
  const brushIndicatorRef = useRef<THREE.Mesh | null>(null)
  const raycasterRef = useRef<THREE.Raycaster>(new THREE.Raycaster())
  const mouseRef = useRef<THREE.Vector2>(new THREE.Vector2())
  const isPaintingRef = useRef(false)
  const wasmLoadedRef = useRef(false)
  const terrainTextureRef = useRef<THREE.DataTexture | null>(null)
  const lodMeshesRef = useRef<THREE.Mesh[]>([])
  const colliderMeshesRef = useRef<Map<string, THREE.Mesh>>(new Map())
  const currentLODRef = useRef(0)
  const animationFrameRef = useRef<number>(0)

  const [brushSettings, setBrushSettings] = useState<BrushSettings>({
    type: 'raise',
    radius: 5,
    strength: 0.1,
    falloff: 2,
    flattenHeight: 0.5,
  })

  const [perlinSettings, setPerlinSettings] = useState<PerlinSettings>({
    seed: 42,
    scale: 30,
    octaves: 6,
    persistence: 0.5,
    lacunarity: 2.0,
  })

  const [terrainSettings, setTerrainSettings] = useState<TerrainSettings>({
    size: 128,
    heightScale: 30,
    wireframe: false,
  })

  const [texture, setTexture] = useState<string>('default')
  const [showBrush, setShowBrush] = useState(true)

  const [lodSettings, setLodSettings] = useState<LODSettings>({
    enabled: true,
    distances: [50, 100, 200],
    showWireframe: false,
  })

  const [colliders, setColliders] = useState<Collider[]>([])
  const [showColliders, setShowColliders] = useState(true)
  const [selectedColliderType, setSelectedColliderType] = useState<'box' | 'sphere'>('box')
  const [collisionStatus, setCollisionStatus] = useState<string>('无碰撞')
  const [currentLOD, setCurrentLOD] = useState(0)

  const updateTerrainTexture = useCallback((texType: string) => {
    if (!terrainDataRef.current) return

    const terrain = terrainDataRef.current
    const rgbaData = terrain.generate_texture_rgba(texType)
    const width = Math.min(terrain.get_width(), 512)
    const height = Math.min(terrain.get_height(), 512)

    const clampedData = new Uint8ClampedArray(rgbaData.buffer, rgbaData.byteOffset, rgbaData.byteLength)

    if (terrainTextureRef.current) {
      terrainTextureRef.current.image.data.set(clampedData)
      terrainTextureRef.current.needsUpdate = true
    } else {
      const texture = new THREE.DataTexture(
        clampedData,
        width,
        height,
        THREE.RGBAFormat,
        THREE.UnsignedByteType
      )
      texture.wrapS = THREE.RepeatWrapping
      texture.wrapT = THREE.RepeatWrapping
      texture.magFilter = THREE.LinearFilter
      texture.minFilter = THREE.LinearMipmapLinearFilter
      texture.generateMipmaps = true
      texture.needsUpdate = true
      terrainTextureRef.current = texture
    }

    if (terrainMeshRef.current) {
      const material = terrainMeshRef.current.material as THREE.MeshStandardMaterial
      material.map = terrainTextureRef.current
      material.needsUpdate = true
    }

    lodMeshesRef.current.forEach(mesh => {
      if (mesh) {
        const material = mesh.material as THREE.MeshStandardMaterial
        material.map = terrainTextureRef.current
        material.needsUpdate = true
      }
    })
  }, [])

  const updateTerrainGeometry = useCallback(() => {
    if (!terrainDataRef.current || !terrainMeshRef.current) return

    const terrain = terrainDataRef.current
    const vertices = terrain.get_vertices(terrainSettings.heightScale)
    const normals = terrain.generate_normals(terrainSettings.heightScale)
    const uvs = terrain.generate_uvs()
    const indices = terrain.get_indices()

    const updateGeometryAttrs = (geometry: THREE.BufferGeometry, lodLevel: number) => {
      let verts = vertices
      let norms = normals
      let uvs_data = uvs
      let idxs = indices

      if (lodLevel > 0) {
        verts = terrain.get_vertices_lod(terrainSettings.heightScale, lodLevel)
        norms = terrain.get_normals_lod(terrainSettings.heightScale, lodLevel)
        uvs_data = terrain.get_uvs_lod(lodLevel)
        idxs = terrain.get_indices_lod(lodLevel)
      }

      const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute
      const normAttr = geometry.getAttribute('normal') as THREE.BufferAttribute
      const uvAttr = geometry.getAttribute('uv') as THREE.BufferAttribute
      const indexAttr = geometry.getIndex() as THREE.BufferAttribute

      if (posAttr && posAttr.count === verts.length / 3) {
        const posArray = posAttr.array as Float32Array
        posArray.set(verts)
        posAttr.needsUpdate = true
        posAttr.updateRange.count = posArray.length
        posAttr.updateRange.offset = 0
      } else {
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
      }

      if (normAttr && normAttr.count === norms.length / 3) {
        const normArray = normAttr.array as Float32Array
        normArray.set(norms)
        normAttr.needsUpdate = true
        normAttr.updateRange.count = normArray.length
        normAttr.updateRange.offset = 0
      } else {
        geometry.setAttribute('normal', new THREE.Float32BufferAttribute(norms, 3))
      }

      if (uvAttr && uvAttr.count === uvs_data.length / 2) {
        const uvArray = uvAttr.array as Float32Array
        uvArray.set(uvs_data)
        uvAttr.needsUpdate = true
        uvAttr.updateRange.count = uvArray.length
        uvAttr.updateRange.offset = 0
      } else {
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs_data, 2))
      }

      if (indexAttr && indexAttr.count === idxs.length) {
        const idxArray = indexAttr.array as Uint32Array
        idxArray.set(idxs)
        indexAttr.needsUpdate = true
        indexAttr.updateRange.count = idxArray.length
        indexAttr.updateRange.offset = 0
      } else {
        geometry.setIndex(new THREE.Uint32BufferAttribute(idxs, 1))
      }

      geometry.computeVertexNormals()
      geometry.computeBoundingBox()
      geometry.computeBoundingSphere()

      geometry.attributes.position.needsUpdate = true
      geometry.attributes.normal.needsUpdate = true
      geometry.attributes.uv.needsUpdate = true
      if (geometry.index) {
        geometry.index.needsUpdate = true
      }

      geometry.clearGroups()
      geometry.setDrawRange(0, idxs.length)

      geometry.verticesNeedUpdate = true
      geometry.normalsNeedUpdate = true
      geometry.uvsNeedUpdate = true
      geometry.groupsNeedUpdate = true
      geometry.boundingBox = null
      geometry.boundingSphere = null
      geometry.computeBoundingBox()
      geometry.computeBoundingSphere()
    }

    updateGeometryAttrs(terrainMeshRef.current.geometry, 0)
    lodMeshesRef.current.forEach((mesh, index) => {
      if (mesh) {
        updateGeometryAttrs(mesh.geometry, index + 1)
      }
    })
  }, [terrainSettings.heightScale])

  const checkCollisions = useCallback(() => {
    if (!terrainDataRef.current) return

    const terrain = terrainDataRef.current
    let collisionFound = false

    for (const collider of colliders) {
      if (collider.type === 'sphere') {
        const hit = terrain.check_sphere_collision(
          collider.position.x,
          collider.position.y,
          collider.position.z,
          collider.radius || 1,
          terrainSettings.heightScale
        )
        if (hit) {
          collisionFound = true
          break
        }
      } else if (collider.type === 'box') {
        const size = collider.size || { x: 2, y: 2, z: 2 }
        const hit = terrain.check_box_collision(
          collider.position.x - size.x / 2,
          collider.position.y - size.y / 2,
          collider.position.z - size.z / 2,
          collider.position.x + size.x / 2,
          collider.position.y + size.y / 2,
          collider.position.z + size.z / 2,
          terrainSettings.heightScale
        )
        if (hit) {
          collisionFound = true
          break
        }
      }
    }

    if (collisionFound) {
      setCollisionStatus('⚠️ 检测到碰撞')
    } else {
      setCollisionStatus('✓ 无碰撞')
    }
  }, [colliders, terrainSettings.heightScale])

  const addCollider = useCallback(() => {
    const newCollider: Collider = {
      id: Date.now().toString(),
      type: selectedColliderType,
      position: { x: terrainSettings.size / 2, y: 10, z: terrainSettings.size / 2 },
      color: '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0'),
      ...(selectedColliderType === 'sphere' ? { radius: 2 } : { size: { x: 4, y: 4, z: 4 } }),
    }

    setColliders(prev => [...prev, newCollider])
  }, [selectedColliderType, terrainSettings.size])

  const removeCollider = useCallback((id: string) => {
    setColliders(prev => prev.filter(c => c.id !== id))
    const mesh = colliderMeshesRef.current.get(id)
    if (mesh && sceneRef.current) {
      sceneRef.current.remove(mesh)
      colliderMeshesRef.current.delete(id)
    }
  }, [])

  const updateColliderVisual = useCallback((collider: Collider) => {
    if (!sceneRef.current) return

    let mesh = colliderMeshesRef.current.get(collider.id)

    if (!mesh) {
      let geometry: THREE.BufferGeometry
      if (collider.type === 'sphere') {
        geometry = new THREE.SphereGeometry(collider.radius || 1, 16, 16)
      } else {
        const size = collider.size || { x: 2, y: 2, z: 2 }
        geometry = new THREE.BoxGeometry(size.x, size.y, size.z)
      }

      const material = new THREE.MeshBasicMaterial({
        color: new THREE.Color(collider.color),
        transparent: true,
        opacity: 0.5,
        wireframe: false,
      })

      mesh = new THREE.Mesh(geometry, material)
      sceneRef.current.add(mesh)
      colliderMeshesRef.current.set(collider.id, mesh)
    }

    mesh.position.set(collider.position.x, collider.position.y, collider.position.z)
    mesh.visible = showColliders
  }, [showColliders])

  const getTerrainHeight = useCallback((x: number, z: number) => {
    if (!terrainDataRef.current) return 0
    return terrainDataRef.current.get_height_bilinear(x, z, terrainSettings.heightScale)
  }, [terrainSettings.heightScale])

  const applyBrush = useCallback((centerX: number, centerY: number) => {
    if (!terrainDataRef.current) return

    const terrain = terrainDataRef.current
    const { type, radius, strength, falloff, flattenHeight } = brushSettings

    switch (type) {
      case 'raise':
        terrain.brush_raise(centerX, centerY, radius, strength, falloff)
        break
      case 'lower':
        terrain.brush_lower(centerX, centerY, radius, strength, falloff)
        break
      case 'smooth':
        terrain.smooth(centerX, centerY, radius)
        break
      case 'flatten':
        terrain.flatten(centerX, centerY, radius, flattenHeight)
        break
    }

    updateTerrainGeometry()
    updateTerrainTexture(texture)
  }, [brushSettings, texture, updateTerrainGeometry, updateTerrainTexture])

  useEffect(() => {
    const loadWasm = async () => {
      try {
        const wasm = await import('./wasm/terrain_wasm')
        await wasm.default()
        const terrain = new wasm.TerrainData(terrainSettings.size, terrainSettings.size)
        terrain.generate_perlin_noise(
          perlinSettings.seed,
          perlinSettings.scale,
          perlinSettings.octaves,
          perlinSettings.persistence,
          perlinSettings.lacunarity
        )
        terrainDataRef.current = terrain
        wasmLoadedRef.current = true
      } catch (e) {
        console.log('WASM not loaded, using fallback')
        wasmLoadedRef.current = true
      }
    }
    loadWasm()
  }, [])

  useEffect(() => {
    if (!containerRef.current || !wasmLoadedRef.current) return

    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x87ceeb)
    sceneRef.current = scene

    const camera = new THREE.PerspectiveCamera(
      60,
      containerRef.current.clientWidth / containerRef.current.clientHeight,
      0.1,
      1000
    )
    camera.position.set(80, 60, 80)
    cameraRef.current = camera

    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setSize(containerRef.current.clientWidth, containerRef.current.clientHeight)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    containerRef.current.appendChild(renderer.domElement)
    rendererRef.current = renderer

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.05
    controlsRef.current = controls

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6)
    scene.add(ambientLight)

    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8)
    directionalLight.position.set(50, 100, 50)
    directionalLight.castShadow = true
    directionalLight.shadow.mapSize.width = 2048
    directionalLight.shadow.mapSize.height = 2048
    scene.add(directionalLight)

    const geometry = new THREE.BufferGeometry()
    const vertexCount = terrainSettings.size * terrainSettings.size
    const indexCount = (terrainSettings.size - 1) * (terrainSettings.size - 1) * 6

    geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(vertexCount * 3), 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(vertexCount * 3), 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(vertexCount * 2), 2))
    geometry.setIndex(new THREE.Uint32BufferAttribute(new Uint32Array(indexCount), 1))

    const material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      wireframe: terrainSettings.wireframe,
      side: THREE.DoubleSide,
      roughness: 0.8,
      metalness: 0.1,
    })

    const terrainMesh = new THREE.Mesh(geometry, material)
    terrainMesh.receiveShadow = true
    terrainMesh.castShadow = true
    scene.add(terrainMesh)
    terrainMeshRef.current = terrainMesh

    const createLODGeometry = (lodLevel: number) => {
      const step = Math.pow(2, lodLevel)
      const lodSize = Math.floor((terrainSettings.size - 1) / step) + 1
      const vertexCount = lodSize * lodSize
      const indexCount = (lodSize - 1) * (lodSize - 1) * 6

      const geom = new THREE.BufferGeometry()
      geom.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(vertexCount * 3), 3))
      geom.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(vertexCount * 3), 3))
      geom.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(vertexCount * 2), 2))
      geom.setIndex(new THREE.Uint32BufferAttribute(new Uint32Array(indexCount), 1))
      return geom
    }

    if (terrainDataRef.current) {
      const maxLOD = terrainDataRef.current.get_max_lod_level()
      for (let i = 0; i <= maxLOD; i++) {
        if (i === 0) continue
        const lodGeom = createLODGeometry(i)
        const lodMaterial = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          wireframe: lodSettings.showWireframe,
          side: THREE.DoubleSide,
          roughness: 0.8,
          metalness: 0.1,
        })
        const lodMesh = new THREE.Mesh(lodGeom, lodMaterial)
        lodMesh.visible = false
        scene.add(lodMesh)
        lodMeshesRef.current.push(lodMesh)
      }
    }

    const brushGeometry = new THREE.RingGeometry(0.1, 1, 32)
    const brushMaterial = new THREE.MeshBasicMaterial({ color: 0xff0000, side: THREE.DoubleSide, transparent: true, opacity: 0.5 })
    const brushIndicator = new THREE.Mesh(brushGeometry, brushMaterial)
    brushIndicator.rotation.x = -Math.PI / 2
    brushIndicator.visible = false
    scene.add(brushIndicator)
    brushIndicatorRef.current = brushIndicator

    const gridHelper = new THREE.GridHelper(terrainSettings.size + 10, 50)
    gridHelper.position.set(terrainSettings.size / 2 - 0.5, -0.01, terrainSettings.size / 2 - 0.5)
    scene.add(gridHelper)

    const terrainCenter = new THREE.Vector3(
      terrainSettings.size / 2 - 0.5,
      0,
      terrainSettings.size / 2 - 0.5
    )

    const animate = () => {
      animationFrameRef.current = requestAnimationFrame(animate)
      controls.update()

      if (lodSettings.enabled && cameraRef.current) {
        const distance = cameraRef.current.position.distanceTo(terrainCenter)
        let newLOD = 0
        for (let i = lodSettings.distances.length - 1; i >= 0; i--) {
          if (distance > lodSettings.distances[i]) {
            newLOD = i + 1
            break
          }
        }

        if (newLOD !== currentLODRef.current) {
          currentLODRef.current = newLOD
          setCurrentLOD(newLOD)

          if (terrainMeshRef.current) {
            terrainMeshRef.current.visible = newLOD === 0
          }
          lodMeshesRef.current.forEach((mesh, idx) => {
            if (mesh) {
              mesh.visible = idx + 1 === newLOD
            }
          })
        }
      }

      checkCollisions()

      renderer.render(scene, camera)
    }
    animate()

    const handleResize = () => {
      if (!containerRef.current) return
      camera.aspect = containerRef.current.clientWidth / containerRef.current.clientHeight
      camera.updateProjectionMatrix()
      renderer.setSize(containerRef.current.clientWidth, containerRef.current.clientHeight)
    }
    window.addEventListener('resize', handleResize)

    if (terrainDataRef.current) {
      setTimeout(() => {
        updateTerrainGeometry()
        updateTerrainTexture(texture)
      }, 100)
    }

    return () => {
      cancelAnimationFrame(animationFrameRef.current)
      window.removeEventListener('resize', handleResize)
      renderer.dispose()
      if (containerRef.current && renderer.domElement.parentNode === containerRef.current) {
        containerRef.current.removeChild(renderer.domElement)
      }
    }
  }, [terrainSettings.size, terrainSettings.wireframe, updateTerrainGeometry, updateTerrainTexture, texture, lodSettings, checkCollisions])

  useEffect(() => {
    const handleMouseMove = (event: MouseEvent) => {
      if (!containerRef.current || !terrainMeshRef.current || !cameraRef.current) return

      const rect = containerRef.current.getBoundingClientRect()
      mouseRef.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
      mouseRef.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1

      raycasterRef.current.setFromCamera(mouseRef.current, cameraRef.current)
      
      const meshesToTest: THREE.Mesh[] = []
      if (terrainMeshRef.current && terrainMeshRef.current.visible) {
        meshesToTest.push(terrainMeshRef.current)
      }
      lodMeshesRef.current.forEach(mesh => {
        if (mesh && mesh.visible) {
          meshesToTest.push(mesh)
        }
      })
      
      const intersects = raycasterRef.current.intersectObjects(meshesToTest)

      if (intersects.length > 0 && brushIndicatorRef.current) {
        const point = intersects[0].point
        brushIndicatorRef.current.position.set(point.x, 0.02, point.z)
        brushIndicatorRef.current.scale.setScalar(brushSettings.radius)
        brushIndicatorRef.current.visible = showBrush

        if (isPaintingRef.current) {
          const localX = point.x
          const localZ = point.z
          applyBrush(localX, localZ)
        }
      } else if (brushIndicatorRef.current) {
        brushIndicatorRef.current.visible = false
      }
    }

    const handleMouseDown = (e: MouseEvent) => {
      if (e.button === 0) {
        isPaintingRef.current = true
      }
    }

    const handleMouseUp = (e: MouseEvent) => {
      if (e.button === 0) {
        isPaintingRef.current = false
      }
    }

    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mousedown', handleMouseDown)
    window.addEventListener('mouseup', handleMouseUp)

    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mousedown', handleMouseDown)
      window.removeEventListener('mouseup', handleMouseUp)
    }
  }, [brushSettings.radius, showBrush, applyBrush])

  useEffect(() => {
    colliders.forEach(collider => {
      updateColliderVisual(collider)
    })
  }, [colliders, updateColliderVisual])

  const generatePerlin = () => {
    if (!terrainDataRef.current) return
    terrainDataRef.current.generate_perlin_noise(
      perlinSettings.seed,
      perlinSettings.scale,
      perlinSettings.octaves,
      perlinSettings.persistence,
      perlinSettings.lacunarity
    )
    updateTerrainGeometry()
    updateTerrainTexture(texture)
  }

  const exportGLB = () => {
    if (!terrainDataRef.current) return
    const glbData = terrainDataRef.current.export_glb(terrainSettings.heightScale, texture)
    const blob = new Blob([glbData], { type: 'application/octet-stream' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'terrain.glb'
    a.click()
    URL.revokeObjectURL(url)
  }

  const resetTerrain = () => {
    if (!terrainDataRef.current) return
    const terrain = terrainDataRef.current
    for (let y = 0; y < terrain.get_height(); y++) {
      for (let x = 0; x < terrain.get_width(); x++) {
        terrain.set_height(x, y, 0)
      }
    }
    updateTerrainGeometry()
    updateTerrainTexture(texture)
  }

  return (
    <div className="app">
      <div className="sidebar">
        <h1>3D 地形编辑器</h1>

        <div className="section">
          <h3>画笔工具</h3>
          <div className="button-group">
            {(['raise', 'lower', 'smooth', 'flatten'] as const).map((type) => (
              <button
                key={type}
                className={brushSettings.type === type ? 'active' : ''}
                onClick={() => setBrushSettings(s => ({ ...s, type }))}
              >
                {type === 'raise' ? '升高' : type === 'lower' ? '降低' : type === 'smooth' ? '平滑' : '平整'}
              </button>
            ))}
          </div>

          <label>
            半径: {brushSettings.radius}
            <input
              type="range"
              min="1"
              max="20"
              value={brushSettings.radius}
              onChange={(e) => setBrushSettings(s => ({ ...s, radius: Number(e.target.value) }))}
            />
          </label>

          <label>
            强度: {brushSettings.strength.toFixed(2)}
            <input
              type="range"
              min="0.01"
              max="0.5"
              step="0.01"
              value={brushSettings.strength}
              onChange={(e) => setBrushSettings(s => ({ ...s, strength: Number(e.target.value) }))}
            />
          </label>

          <label>
            衰减: {brushSettings.falloff.toFixed(1)}
            <input
              type="range"
              min="0.1"
              max="4"
              step="0.1"
              value={brushSettings.falloff}
              onChange={(e) => setBrushSettings(s => ({ ...s, falloff: Number(e.target.value) }))}
            />
          </label>

          {brushSettings.type === 'flatten' && (
            <label>
              平整高度: {brushSettings.flattenHeight.toFixed(2)}
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={brushSettings.flattenHeight}
                onChange={(e) => setBrushSettings(s => ({ ...s, flattenHeight: Number(e.target.value) }))}
              />
            </label>
          )}

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={showBrush}
              onChange={(e) => setShowBrush(e.target.checked)}
            />
            显示画笔指示器
          </label>
        </div>

        <div className="section">
          <h3>Perlin 噪声生成</h3>
          <label>
            种子: {perlinSettings.seed}
            <input
              type="number"
              value={perlinSettings.seed}
              onChange={(e) => setPerlinSettings(s => ({ ...s, seed: Number(e.target.value) }))}
            />
          </label>

          <label>
            缩放: {perlinSettings.scale}
            <input
              type="range"
              min="5"
              max="100"
              value={perlinSettings.scale}
              onChange={(e) => setPerlinSettings(s => ({ ...s, scale: Number(e.target.value) }))}
            />
          </label>

          <label>
            八度: {perlinSettings.octaves}
            <input
              type="range"
              min="1"
              max="10"
              value={perlinSettings.octaves}
              onChange={(e) => setPerlinSettings(s => ({ ...s, octaves: Number(e.target.value) }))}
            />
          </label>

          <label>
            持续度: {perlinSettings.persistence.toFixed(2)}
            <input
              type="range"
              min="0.1"
              max="1"
              step="0.01"
              value={perlinSettings.persistence}
              onChange={(e) => setPerlinSettings(s => ({ ...s, persistence: Number(e.target.value) }))}
            />
          </label>

          <label>
            间隙度: {perlinSettings.lacunarity.toFixed(1)}
            <input
              type="range"
              min="1"
              max="4"
              step="0.1"
              value={perlinSettings.lacunarity}
              onChange={(e) => setPerlinSettings(s => ({ ...s, lacunarity: Number(e.target.value) }))}
            />
          </label>

          <button onClick={generatePerlin}>生成地形</button>
        </div>

        <div className="section">
          <h3>地形设置</h3>
          <label>
            高度缩放: {terrainSettings.heightScale}
            <input
              type="range"
              min="5"
              max="100"
              value={terrainSettings.heightScale}
              onChange={(e) => {
                setTerrainSettings(s => ({ ...s, heightScale: Number(e.target.value) }))
                setTimeout(updateTerrainGeometry, 0)
              }}
            />
          </label>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={terrainSettings.wireframe}
              onChange={(e) => {
                setTerrainSettings(s => ({ ...s, wireframe: e.target.checked }))
                if (terrainMeshRef.current) {
                  (terrainMeshRef.current.material as THREE.MeshStandardMaterial).wireframe = e.target.checked
                }
              }}
            />
            线框模式
          </label>
        </div>

        <div className="section">
          <h3>纹理贴图</h3>
          <div className="button-group">
            {['default', 'grass', 'rock', 'snow'].map((tex) => (
              <button
                key={tex}
                className={texture === tex ? 'active' : ''}
                onClick={() => {
                  setTexture(tex)
                  updateTerrainTexture(tex)
                }}
              >
                {tex === 'default' ? '默认' : tex === 'grass' ? '草地' : tex === 'rock' ? '岩石' : '雪地'}
              </button>
            ))}
          </div>
        </div>

        <div className="section">
          <h3>LOD 细节优化</h3>
          <div style={{ marginBottom: '10px', padding: '8px', background: '#45475a', borderRadius: '6px' }}>
            <p style={{ margin: 0, fontSize: '12px' }}>当前 LOD 等级: <strong style={{ color: '#f9e2af' }}>LOD {currentLOD}</strong></p>
          </div>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={lodSettings.enabled}
              onChange={(e) => {
                setLodSettings(s => ({ ...s, enabled: e.target.checked }))
                if (terrainMeshRef.current) {
                  terrainMeshRef.current.visible = !e.target.checked || currentLOD === 0
                }
                lodMeshesRef.current.forEach((mesh, idx) => {
                  if (mesh) {
                    mesh.visible = e.target.checked && idx + 1 === currentLOD
                  }
                })
              }}
            />
            启用 LOD
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={lodSettings.showWireframe}
              onChange={(e) => {
                setLodSettings(s => ({ ...s, showWireframe: e.target.checked }))
                lodMeshesRef.current.forEach(mesh => {
                  if (mesh) {
                    (mesh.material as THREE.MeshStandardMaterial).wireframe = e.target.checked
                  }
                })
              }}
            />
            LOD 网格线框显示
          </label>
          <label>
            LOD1 距离: {lodSettings.distances[0]}
            <input
              type="range"
              min="20"
              max="100"
              value={lodSettings.distances[0]}
              onChange={(e) => {
                const newDistances = [...lodSettings.distances]
                newDistances[0] = Number(e.target.value)
                newDistances[1] = Math.max(newDistances[0] + 20, newDistances[1])
                newDistances[2] = Math.max(newDistances[1] + 30, newDistances[2])
                setLodSettings(s => ({ ...s, distances: newDistances }))
              }}
            />
          </label>
          <label>
            LOD2 距离: {lodSettings.distances[1]}
            <input
              type="range"
              min="40"
              max="200"
              value={lodSettings.distances[1]}
              onChange={(e) => {
                const newDistances = [...lodSettings.distances]
                newDistances[1] = Number(e.target.value)
                newDistances[2] = Math.max(newDistances[1] + 30, newDistances[2])
                setLodSettings(s => ({ ...s, distances: newDistances }))
              }}
            />
          </label>
          <label>
            LOD3 距离: {lodSettings.distances[2]}
            <input
              type="range"
              min="60"
              max="400"
              value={lodSettings.distances[2]}
              onChange={(e) => {
                const newDistances = [...lodSettings.distances]
                newDistances[2] = Number(e.target.value)
                setLodSettings(s => ({ ...s, distances: newDistances }))
              }}
            />
          </label>
        </div>

        <div className="section">
          <h3>碰撞检测</h3>
          <div style={{ marginBottom: '10px', padding: '8px', borderRadius: '6px', background: collisionStatus.includes('检测到') ? '#f38ba833' : '#a6e3a133' }}>
            <p style={{ margin: 0, fontSize: '13px', fontWeight: 'bold', color: collisionStatus.includes('检测到') ? '#f38ba8' : '#a6e3a1' }}>
              {collisionStatus}
            </p>
          </div>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={showColliders}
              onChange={(e) => setShowColliders(e.target.checked)}
            />
            显示碰撞体
          </label>
          <div className="button-group">
            {(['box', 'sphere'] as const).map((type) => (
              <button
                key={type}
                className={selectedColliderType === type ? 'active' : ''}
                onClick={() => setSelectedColliderType(type)}
              >
                {type === 'box' ? '立方体' : '球体'}
              </button>
            ))}
          </div>
          <button onClick={addCollider}>添加碰撞体</button>
          {colliders.length > 0 && (
            <div style={{ marginTop: '10px' }}>
              <p style={{ fontSize: '12px', marginBottom: '8px', color: '#a6adc8' }}>碰撞体列表:</p>
              {colliders.map((collider) => (
                <div key={collider.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px', marginBottom: '4px', background: '#45475a', borderRadius: '4px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <div style={{ width: '12px', height: '12px', background: collider.color, borderRadius: collider.type === 'sphere' ? '50%' : '2px' }} />
                    <span style={{ fontSize: '11px' }}>
                      {collider.type === 'box' ? '立方体' : '球体'}
                    </span>
                  </div>
                  <button
                    onClick={() => removeCollider(collider.id)}
                    style={{ padding: '2px 8px', fontSize: '11px', background: '#f38ba8' }}
                  >
                    删除
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="section">
          <h3>导出</h3>
          <button onClick={exportGLB}>导出 GLB 文件</button>
          <button onClick={resetTerrain} className="danger">重置地形</button>
        </div>

        <div className="help">
          <p><strong>操作说明:</strong></p>
          <p>• 左键拖动: 绘制地形</p>
          <p>• 右键拖动: 旋转视角</p>
          <p>• 滚轮: 缩放</p>
          <p>• 中键拖动: 平移</p>
          <p style={{ marginTop: '8px' }}><strong>LOD 说明:</strong></p>
          <p>• 相机距离地形越远, LOD 等级越高</p>
          <p>• 高 LOD = 更少的三角形 = 更高性能</p>
          <p style={{ marginTop: '8px' }}><strong>碰撞检测:</strong></p>
          <p>• 添加立方体/球体碰撞体</p>
          <p>• 实时检测与地形的碰撞</p>
          <p>• 碰撞体半透明显示便于调试</p>
        </div>
      </div>

      <div className="canvas-container" ref={containerRef} />
    </div>
  )
}

export default App
