import { useEffect, useRef } from 'react';

interface SpatialBackdropProps {
  theme: 'light' | 'dark';
  isAuditing: boolean;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

type Edge = [number, number, boolean];

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

/** Build a frequency-2 geodesic icosahedron for crisp 3D spatial wireframe rendering. */
function createGeodesicMesh(): { vertices: Vec3[]; edges: Edge[]; primaryCount: number } {
  const phi = (1 + Math.sqrt(5)) / 2;
  const baseVertices: Vec3[] = [
    [-1, phi, 0],
    [1, phi, 0],
    [-1, -phi, 0],
    [1, -phi, 0],
    [0, -1, phi],
    [0, 1, phi],
    [0, -1, -phi],
    [0, 1, -phi],
    [phi, 0, -1],
    [phi, 0, 1],
    [-phi, 0, -1],
    [-phi, 0, 1],
  ].map(([x, y, z]) => normalize({ x, y, z }));

  const baseFaces: [number, number, number][] = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ];

  const vertices = [...baseVertices];
  const midpointCache = new Map<string, number>();

  const getMidpoint = (a: number, b: number): number => {
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    const existing = midpointCache.get(key);
    if (existing !== undefined) return existing;
    const va = vertices[a];
    const vb = vertices[b];
    const idx = vertices.length;
    vertices.push(
      normalize({
        x: (va.x + vb.x) * 0.5,
        y: (va.y + vb.y) * 0.5,
        z: (va.z + vb.z) * 0.5,
      }),
    );
    midpointCache.set(key, idx);
    return idx;
  };

  const subFaces: [number, number, number][] = [];
  for (const [a, b, c] of baseFaces) {
    const ab = getMidpoint(a, b);
    const bc = getMidpoint(b, c);
    const ca = getMidpoint(c, a);
    subFaces.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
  }

  const edgeSet = new Map<string, Edge>();
  const addEdge = (i: number, j: number) => {
    const a = Math.min(i, j);
    const b = Math.max(i, j);
    const key = `${a}:${b}`;
    if (!edgeSet.has(key)) {
      const touchesPrimary = a < baseVertices.length || b < baseVertices.length;
      edgeSet.set(key, [a, b, touchesPrimary]);
    }
  };

  for (const [a, b, c] of subFaces) {
    addEdge(a, b);
    addEdge(b, c);
    addEdge(c, a);
  }

  return {
    vertices,
    edges: Array.from(edgeSet.values()),
    primaryCount: baseVertices.length,
  };
}

const GEODESIC = createGeodesicMesh();

export function SpatialBackdrop({ theme, isAuditing }: SpatialBackdropProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const themeRef = useRef(theme);
  const auditingRef = useRef(isAuditing);
  const redrawRef = useRef<(() => void) | null>(null);

  themeRef.current = theme;
  auditingRef.current = isAuditing;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const finePointer = window.matchMedia('(pointer: fine)').matches;

    let width = Math.max(320, host.clientWidth || window.innerWidth);
    let height = Math.max(460, host.clientHeight || 560);
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const applySize = () => {
      width = Math.max(320, host.clientWidth || window.innerWidth);
      height = Math.max(460, host.clientHeight || 560);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    applySize();

    let yaw = 0.42;
    let pitch = 0.24;
    let targetMouseX = 0;
    let targetMouseY = 0;
    let mouseX = 0;
    let mouseY = 0;
    let speedFactor = auditingRef.current ? 1.9 : 1;
    let orbitPhase = 0;
    let inView = true;
    let docVisible = !document.hidden;
    let rafId = 0;
    let lastTime = performance.now();

    const project = (v: Vec3, cx: number, cy: number, focal: number) => {
      const perspective = focal / (focal - v.z);
      return {
        x: cx + v.x * perspective,
        y: cy + v.y * perspective,
        z: v.z,
        scale: perspective,
      };
    };

    const rotatePoint = (v: Vec3, rx: number, ry: number): Vec3 => {
      const cosY = Math.cos(ry);
      const sinY = Math.sin(ry);
      const x1 = v.x * cosY - v.z * sinY;
      const z1 = v.x * sinY + v.z * cosY;

      const cosX = Math.cos(rx);
      const sinX = Math.sin(rx);
      const y2 = v.y * cosX - z1 * sinX;
      const z2 = v.y * sinX + z1 * cosX;

      return { x: x1, y: y2, z: z2 };
    };

    const drawFrame = (time: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (time - lastTime) / 1000));
      lastTime = time;

      const targetSpeed = auditingRef.current ? 2.15 : 1;
      speedFactor += (targetSpeed - speedFactor) * 0.06;

      if (!reducedMotion) {
        yaw += dt * 0.14 * speedFactor;
        orbitPhase += dt * 0.42 * speedFactor;
        mouseX += (targetMouseX - mouseX) * 0.045;
        mouseY += (targetMouseY - mouseY) * 0.045;
      }

      const dark = themeRef.current === 'dark';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const cx = width * 0.5;
      const cy = height * 0.42;
      const radius = Math.max(148, Math.min(238, width * 0.23));
      const focal = 780;

      const rx = pitch + mouseY * 0.18 + Math.sin(yaw * 0.55) * 0.05;
      const ry = yaw + mouseX * 0.24;

      // Subtle receding 3D perspective floor plane
      const floorY = radius * 1.48;
      const gridHalfW = Math.min(540, width * 0.52);
      const gridCols = 10;
      const gridRows = 5;
      const gridAlpha = dark ? 0.11 : 0.065;
      ctx.lineWidth = 1;
      ctx.strokeStyle = dark ? `rgba(96, 165, 250, ${gridAlpha})` : `rgba(37, 99, 235, ${gridAlpha})`;

      for (let c = -gridCols; c <= gridCols; c++) {
        const x = (c / gridCols) * gridHalfW;
        const pNear = project(
          { x: x + mouseX * -14, y: floorY, z: 220 },
          cx,
          cy,
          focal,
        );
        const pFar = project(
          { x: x + mouseX * -4, y: floorY, z: -420 },
          cx,
          cy,
          focal,
        );
        ctx.beginPath();
        ctx.moveTo(pNear.x, pNear.y);
        ctx.lineTo(pFar.x, pFar.y);
        ctx.stroke();
      }

      for (let r = 0; r <= gridRows; r++) {
        const z = 220 - (r / gridRows) * 640;
        const pLeft = project({ x: -gridHalfW + mouseX * -8, y: floorY, z }, cx, cy, focal);
        const pRight = project({ x: gridHalfW + mouseX * -8, y: floorY, z }, cx, cy, focal);
        ctx.globalAlpha = 1 - r / (gridRows + 1);
        ctx.beginPath();
        ctx.moveTo(pLeft.x, pLeft.y);
        ctx.lineTo(pRight.x, pRight.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Ambient core wash inside sphere
      const coreGlow = ctx.createRadialGradient(cx, cy, 8, cx, cy, radius * 1.42);
      if (dark) {
        coreGlow.addColorStop(0, auditingRef.current ? 'rgba(59, 130, 246, 0.17)' : 'rgba(59, 130, 246, 0.10)');
        coreGlow.addColorStop(0.55, 'rgba(124, 58, 237, 0.05)');
        coreGlow.addColorStop(1, 'rgba(7, 10, 18, 0)');
      } else {
        coreGlow.addColorStop(0, auditingRef.current ? 'rgba(37, 99, 235, 0.09)' : 'rgba(37, 99, 235, 0.055)');
        coreGlow.addColorStop(0.6, 'rgba(99, 102, 241, 0.03)');
        coreGlow.addColorStop(1, 'rgba(246, 247, 251, 0)');
      }
      ctx.fillStyle = coreGlow;
      ctx.fillRect(0, 0, width, height);

      // Transform geodesic vertices
      const transformed = GEODESIC.vertices.map((v) => {
        const r = rotatePoint(
          { x: v.x * radius, y: v.y * radius, z: v.z * radius },
          rx,
          ry,
        );
        return { raw: r, p: project(r, cx, cy, focal) };
      });

      // Depth-sorted edges
      const edgeItems = GEODESIC.edges
        .map(([a, b, isPrimary]) => {
          const va = transformed[a];
          const vb = transformed[b];
          const depth = (va.raw.z + vb.raw.z) * 0.5;
          return { va, vb, depth, isPrimary };
        })
        .sort((e1, e2) => e1.depth - e2.depth);

      for (const edge of edgeItems) {
        const depthRatio = (edge.depth / radius + 1) * 0.5;
        const baseAlpha = dark
          ? (edge.isPrimary ? 0.09 : 0.045) + depthRatio * (edge.isPrimary ? 0.21 : 0.10)
          : (edge.isPrimary ? 0.045 : 0.025) + depthRatio * (edge.isPrimary ? 0.11 : 0.055);
        ctx.lineWidth = edge.isPrimary ? 1.05 : 0.75;
        ctx.strokeStyle = dark
          ? edge.isPrimary
            ? `rgba(96, 165, 250, ${baseAlpha.toFixed(3)})`
            : `rgba(129, 140, 248, ${baseAlpha.toFixed(3)})`
          : edge.isPrimary
            ? `rgba(37, 99, 235, ${baseAlpha.toFixed(3)})`
            : `rgba(99, 102, 241, ${baseAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(edge.va.p.x, edge.va.p.y);
        ctx.lineTo(edge.vb.p.x, edge.vb.p.y);
        ctx.stroke();
      }

      // Dual inclined 3D orbital telemetry rings
      const rings = [
        { rad: radius * 1.24, tiltX: 0.42 + mouseY * 0.14, tiltZ: -0.34, phase: orbitPhase, color: dark ? '56, 189, 248' : '37, 99, 235' },
        { rad: radius * 1.38, tiltX: -0.58 + mouseY * 0.12, tiltZ: 0.46, phase: -orbitPhase * 0.85, color: dark ? '167, 139, 250' : '99, 102, 241' },
      ];

      for (const ring of rings) {
        const segments = 64;
        const cosT = Math.cos(ring.tiltX);
        const sinT = Math.sin(ring.tiltX);
        const cosZ = Math.cos(ring.tiltZ);
        const sinZ = Math.sin(ring.tiltZ);

        const projectRingAngle = (theta: number) => {
          const lx = Math.cos(theta) * ring.rad;
          const lz = Math.sin(theta) * ring.rad;
          const y1 = -lz * sinT;
          const z1 = lz * cosT;
          const rxp = lx * cosZ - y1 * sinZ;
          const ryp = lx * sinZ + y1 * cosZ;
          return project({ x: rxp, y: ryp, z: z1 }, cx, cy, focal);
        };

        ctx.lineWidth = 1;
        ctx.strokeStyle = `rgba(${ring.color}, ${dark ? 0.20 : 0.11})`;
        ctx.beginPath();
        for (let i = 0; i <= segments; i++) {
          const pt = projectRingAngle((i / segments) * Math.PI * 2);
          if (i === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();

        // Orbital telemetry bead
        const nodePt = projectRingAngle(ring.phase);
        const glowR = auditingRef.current ? 4.2 : 2.8;
        ctx.fillStyle = `rgba(${ring.color}, ${dark ? 0.85 : 0.65})`;
        ctx.beginPath();
        ctx.arc(nodePt.x, nodePt.y, glowR * nodePt.scale, 0, Math.PI * 2);
        ctx.fill();
      }

      // Highlight forward-facing icosahedron vertices
      for (let i = 0; i < GEODESIC.primaryCount; i++) {
        const item = transformed[i];
        if (item.raw.z < -radius * 0.15) continue;
        const alpha = dark
          ? 0.25 + ((item.raw.z + radius) / (2 * radius)) * 0.55
          : 0.14 + ((item.raw.z + radius) / (2 * radius)) * 0.28;
        ctx.fillStyle = dark
          ? `rgba(147, 197, 253, ${alpha.toFixed(3)})`
          : `rgba(37, 99, 235, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(item.p.x, item.p.y, 1.9 * item.p.scale, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const tick = (time: number) => {
      if (!inView || !docVisible) {
        rafId = 0;
        return;
      }
      drawFrame(time);
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (reducedMotion) {
        drawFrame(performance.now());
        return;
      }
      if (!rafId && inView && docVisible) {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!finePointer || reducedMotion) return;
      targetMouseX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      targetMouseY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };

    const onVisibilityChange = () => {
      docVisible = !document.hidden;
      if (docVisible) startLoop();
      else stopLoop();
    };

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            applySize();
            if (reducedMotion) drawFrame(performance.now());
          })
        : null;
    resizeObserver?.observe(host);

    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              inView = entries.some((entry) => entry.isIntersecting);
              if (inView) startLoop();
              else stopLoop();
            },
            { threshold: 0.01 },
          )
        : null;
    io?.observe(host);

    if (finePointer && !reducedMotion) {
      window.addEventListener('mousemove', onMouseMove, { passive: true });
    }
    document.addEventListener('visibilitychange', onVisibilityChange);

    startLoop();
    redrawRef.current = () => {
      if (reducedMotion) drawFrame(performance.now());
    };

    return () => {
      redrawRef.current = null;
      stopLoop();
      resizeObserver?.disconnect();
      io?.disconnect();
      window.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  useEffect(() => {
    redrawRef.current?.();
  }, [theme, isAuditing]);

  return (
    <div
      ref={hostRef}
      className="print:hidden pointer-events-none absolute inset-x-0 top-0 h-[560px] overflow-hidden select-none"
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
      <div
        className="absolute inset-x-0 bottom-0 h-44"
        style={{
          background: 'linear-gradient(to bottom, transparent 0%, var(--bg) 100%)',
        }}
      />
    </div>
  );
}
