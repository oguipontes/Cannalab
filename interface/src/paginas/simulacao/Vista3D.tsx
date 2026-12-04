// Vista 3D do espaço (three.js): minimalista, só para visualizar. Gira com o
// mouse, aproxima com a roda; clicar num objeto o seleciona também na planta.
import { Box, Maximize } from 'lucide-react'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { BotaoIcone } from '../../componentes/ui'
import type { Catalogo, Objeto } from '../../lib/simulacao'

interface Props {
  L: number
  C: number
  H: number
  objetos: Objeto[]
  cat: Catalogo
  selecionados: string[]
  aoSelecionar: (ids: string[]) => void
}

interface Cena {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  controles: OrbitControls
  sala: THREE.Group
  itens: THREE.Group
  quadro: number
}

function liberar(grupo: THREE.Object3D) {
  grupo.traverse((o) => {
    const m = o as THREE.Mesh
    m.geometry?.dispose()
    const mat = m.material as THREE.Material | THREE.Material[] | undefined
    if (Array.isArray(mat)) mat.forEach((x) => x.dispose())
    else mat?.dispose()
  })
  grupo.clear()
}

const material = (cor: string, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color: cor, roughness: 0.75, metalness: 0.05, ...extra })

function contorno(geo: THREE.BufferGeometry, cor: string, opacidade = 0.55) {
  return new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), new THREE.LineBasicMaterial({ color: cor, transparent: true, opacity: opacidade }))
}

/** Elevação da base: vasos no piso sobre uma bancada sobem para o tampo dela. */
function baseDe(o: Objeto, todos: Objeto[], cat: Catalogo) {
  if (o.elevacao > 0 || !cat.tipos[o.tipo]?.planta) return o.elevacao
  const apoio = todos.find((b) => cat.tipos[b.tipo]?.apoio && Math.abs(o.x - b.x) <= b.largura / 2 && Math.abs(o.y - b.y) <= b.profundidade / 2)
  return apoio ? apoio.elevacao + apoio.altura : 0
}

function montarObjeto(o: Objeto, todos: Objeto[], cat: Catalogo, selecionado: boolean): THREE.Group {
  const t = cat.tipos[o.tipo]
  const g = new THREE.Group()
  g.userData.id = o.id
  const cor = t?.cor ?? '#8b958e'
  const { largura: w, profundidade: d, altura: h } = o
  const borda = selecionado ? '#9ed8b4' : '#d7e0da'
  const forma = t?.forma ?? 'caixa'

  if (forma === 'cilindro') {
    const geo = new THREE.CylinderGeometry(w / 2, w / 2 * 0.92, h, 28)
    const m = new THREE.Mesh(geo, material(cor))
    m.scale.z = d / w
    m.position.y = h / 2
    g.add(m)
    const linhas = contorno(geo, borda, selecionado ? 0.9 : 0.25)
    linhas.scale.z = d / w
    linhas.position.y = h / 2
    g.add(linhas)
    if (t?.planta) {
      // planta: um cone verde suave, maior quando tem planta cadastrada
      const alturaPlanta = o.planta_codigo ? 0.55 : 0.35
      const folhas = new THREE.Mesh(new THREE.ConeGeometry(w * 0.55, alturaPlanta, 7), material('#4fb57f', { roughness: 0.9, flatShading: true }))
      folhas.position.y = h + alturaPlanta / 2
      g.add(folhas)
    }
  } else if (forma === 'tenda' || forma === 'rede') {
    const geo = new THREE.BoxGeometry(w, h, d)
    const m = new THREE.Mesh(geo, material(cor, { transparent: true, opacity: forma === 'tenda' ? 0.08 : 0.05, side: THREE.DoubleSide, depthWrite: false }))
    m.position.y = h / 2
    g.add(m)
    const linhas = contorno(geo, selecionado ? borda : cor, selecionado ? 0.95 : 0.7)
    linhas.position.y = h / 2
    g.add(linhas)
    if (forma === 'rede') {
      const grade = new THREE.GridHelper(Math.max(w, d), 8, cor, cor)
      ;(grade.material as THREE.Material).transparent = true
      ;(grade.material as THREE.Material).opacity = 0.4
      grade.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d))
      g.add(grade)
    }
  } else if (forma === 'camera') {
    const corpo = new THREE.Mesh(new THREE.BoxGeometry(w * 0.6, h * 0.6, d), material('#e9eeea'))
    corpo.position.set(0, h / 2, 0)
    const lente = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.18, w * 0.18, 0.04, 16), material('#1a1f1c'))
    lente.rotation.x = Math.PI / 2
    lente.position.set(0, h / 2, d / 2 + 0.02)
    g.add(corpo, lente)
  } else {
    const geo = new THREE.BoxGeometry(w, h, d)
    const painel = forma === 'painel'
    const extra: THREE.MeshStandardMaterialParameters = painel ? { emissive: '#e88aa8', emissiveIntensity: 0.9 }
      : forma === 'porta' ? { transparent: true, opacity: 0.28, depthWrite: false } : {}
    const m = new THREE.Mesh(geo, material(painel ? '#f2c4d0' : cor, extra))
    m.position.y = h / 2
    g.add(m)
    const linhas = contorno(geo, borda, selecionado ? 0.95 : 0.3)
    linhas.position.y = h / 2
    g.add(linhas)
    if (painel) {
      // cone de luz até o chão (bem transparente)
      const base = baseDe(o, todos, cat)
      const alt = Math.max(0.1, base)
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(Math.max(w, d) * 0.45, Math.max(w, d) * 0.75, alt, 4, 1, true),
        new THREE.MeshBasicMaterial({ color: '#f2b8c6', transparent: true, opacity: 0.06, side: THREE.DoubleSide, depthWrite: false }))
      cone.rotation.y = Math.PI / 4
      cone.userData.ignorar = true
      cone.position.y = -alt / 2
      g.add(cone)
    }
  }
  // dentro do three.js: x = largura, z = comprimento (y da planta), y = altura
  g.position.set(o.x, baseDe(o, todos, cat), o.y)
  g.rotation.y = (-o.rotacao * Math.PI) / 180
  return g
}

/** O computador desenha 3D (WebGL)? Sem placa de vídeo ou com driver ruim, não: aí a vista 3D some e o resto continua. */
let suporte3D: boolean | null = null
function tem3D() {
  if (suporte3D == null) {
    try {
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('webgl2') ?? canvas.getContext('webgl')
      suporte3D = !!ctx
      ;(ctx as WebGLRenderingContext | null)?.getExtension('WEBGL_lose_context')?.loseContext()
    } catch { suporte3D = false }
  }
  return suporte3D
}

function Sem3D() {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-2 rounded-xl bg-[radial-gradient(ellipse_at_top,#1b221d,#121613)] p-6 text-center">
      <Box size={22} className="text-fraco" />
      <p className="text-[0.88rem] font-medium">Vista 3D indisponível neste computador</p>
      <p className="max-w-[300px] text-[0.8rem] text-fraco">O sistema não liberou a aceleração 3D (placa de vídeo ou driver). A planta 2D, a análise e os custos funcionam normalmente.</p>
    </div>
  )
}

export function Vista3D(props: Props) {
  return tem3D() ? <Cena3D {...props} /> : <Sem3D />
}

function Cena3D({ L, C, H, objetos, cat, selecionados, aoSelecionar }: Props) {
  const caixa = useRef<HTMLDivElement>(null)
  const cena = useRef<Cena | null>(null)
  const selecionarRef = useRef(aoSelecionar)
  selecionarRef.current = aoSelecionar

  // cria a cena uma vez
  useEffect(() => {
    const el = caixa.current!
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    // o canvas não pode influenciar o tamanho do contêiner (senão o grid cresce sem parar)
    Object.assign(renderer.domElement.style, { position: 'absolute', inset: '0' })
    el.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    scene.fog = new THREE.Fog('#121613', 18, 60)
    const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 200)
    const controles = new OrbitControls(camera, renderer.domElement)
    controles.enableDamping = true
    controles.maxPolarAngle = Math.PI / 2 - 0.02
    controles.addEventListener('start', () => { jaEnquadrou.current = true })
    scene.add(new THREE.HemisphereLight('#f4fbf6', '#2a332d', 1.6))
    const sol = new THREE.DirectionalLight('#ffffff', 1.4)
    sol.position.set(4, 8, 6)
    scene.add(sol)
    const sala = new THREE.Group()
    const itens = new THREE.Group()
    scene.add(sala, itens)
    const estado: Cena = { renderer, scene, camera, controles, sala, itens, quadro: 0 }
    cena.current = estado

    const redimensionar = () => {
      const { clientWidth: w, clientHeight: h } = el
      renderer.setSize(w, h)
      camera.aspect = w / Math.max(h, 1)
      camera.updateProjectionMatrix()
      if (!jaEnquadrou.current) enquadrarRef.current()
    }
    const obs = new ResizeObserver(redimensionar)
    obs.observe(el)
    redimensionar()

    const animar = () => {
      estado.quadro = requestAnimationFrame(animar)
      controles.update()
      renderer.render(scene, camera)
    }
    animar()

    // clique (sem arrastar) seleciona
    let inicio = { x: 0, y: 0 }
    const baixo = (e: PointerEvent) => { inicio = { x: e.clientX, y: e.clientY } }
    const cima = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - inicio.x, e.clientY - inicio.y) > 4) return
      const r = renderer.domElement.getBoundingClientRect()
      const ponteiro = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      const raio = new THREE.Raycaster()
      raio.setFromCamera(ponteiro, camera)
      const alvo = raio.intersectObjects(itens.children, true).find((i) => (i.object as THREE.Mesh).isMesh && !i.object.userData.ignorar)
      let obj: THREE.Object3D | null = alvo?.object ?? null
      while (obj && !obj.userData.id) obj = obj.parent
      selecionarRef.current(obj ? [obj.userData.id] : [])
    }
    renderer.domElement.addEventListener('pointerdown', baixo)
    renderer.domElement.addEventListener('pointerup', cima)

    return () => {
      cancelAnimationFrame(estado.quadro)
      obs.disconnect()
      controles.dispose()
      liberar(sala)
      liberar(itens)
      renderer.dispose()
      el.removeChild(renderer.domElement)
      cena.current = null
    }
  }, [])

  // câmera em diagonal, afastada o bastante para a sala inteira caber (considera a proporção da tela)
  const enquadrar = () => {
    const c = cena.current
    if (!c) return
    const raio = Math.hypot(L, C, H) / 2
    const meioFov = (c.camera.fov * Math.PI) / 360
    const distancia = (raio / Math.sin(Math.min(meioFov, Math.atan(Math.tan(meioFov) * c.camera.aspect)))) * 1.05
    const direcao = new THREE.Vector3(0.75, 0.85, 1.1).normalize()
    c.controles.target.set(L / 2, H * 0.35, C / 2)
    c.camera.position.copy(c.controles.target).addScaledVector(direcao, distancia)
    c.controles.update()
  }
  const enquadrarRef = useRef(enquadrar)
  enquadrarRef.current = enquadrar
  const jaEnquadrou = useRef(false)

  // sala (piso, grade, paredes) quando as medidas mudam
  useEffect(() => {
    const c = cena.current
    if (!c) return
    liberar(c.sala)
    const piso = new THREE.Mesh(new THREE.PlaneGeometry(L, C), material('#1b211d', { roughness: 1 }))
    piso.rotation.x = -Math.PI / 2
    piso.position.set(L / 2, 0, C / 2)
    c.sala.add(piso)
    const lado = Math.max(L, C)
    const grade = new THREE.GridHelper(lado, Math.round(lado / 0.5), '#2c352f', '#232a25')
    grade.position.set(L / 2, 0.002, C / 2)
    grade.scale.set(L / lado, 1, C / lado)
    c.sala.add(grade)
    // paredes: translúcidas, com o contorno marcado
    const paredes = new THREE.BoxGeometry(L, H, C)
    const caixaParedes = new THREE.Mesh(paredes, new THREE.MeshStandardMaterial({ color: '#a3ada6', transparent: true, opacity: 0.05, side: THREE.BackSide, depthWrite: false }))
    caixaParedes.position.set(L / 2, H / 2, C / 2)
    const linhas = contorno(paredes, '#a3ada6', 0.35)
    linhas.position.copy(caixaParedes.position)
    c.sala.add(caixaParedes, linhas)
    enquadrar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [L, C, H])

  // objetos
  useEffect(() => {
    const c = cena.current
    if (!c) return
    liberar(c.itens)
    for (const o of objetos) c.itens.add(montarObjeto(o, objetos, cat, selecionados.includes(o.id)))
  }, [objetos, cat, selecionados])

  return (
    <div className="relative h-full w-full overflow-hidden rounded-xl bg-[radial-gradient(ellipse_at_top,#1b221d,#121613)]">
      <div ref={caixa} className="absolute inset-0" />
      <div className="pointer-events-none absolute left-3 top-2.5 flex items-center gap-1.5 text-[0.75rem] text-fraco"><Box size={13} /> Vista 3D · arraste para girar</div>
      <div className="absolute right-2 top-2 rounded-lg bg-superficie-2/80 px-1 backdrop-blur">
        <BotaoIcone titulo="Enquadrar" onClick={enquadrar} className="!h-7 !w-7"><Maximize size={13} /></BotaoIcone>
      </div>
    </div>
  )
}
