// SpaceEnvironment.js —— 经典脚本版本（星际穿越虫洞版）
(function () {

const {
  Scene, BufferGeometry, BufferAttribute, Float32BufferAttribute, PointsMaterial, Points,
  FogExp2, MeshBasicMaterial, Mesh, Group, Color, AdditiveBlending,
  PlaneGeometry, DoubleSide, CanvasTexture, SRGBColorSpace,
  AmbientLight, DirectionalLight, HemisphereLight,
  ShaderMaterial, CylinderGeometry, BackSide, SphereGeometry, FrontSide,
  RingGeometry, Vector3, IcosahedronGeometry
} = THREE;

/* ======== GLSL: 3D Simplex Noise ======== */
const SIMPLEX_NOISE_GLSL = `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}

float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0);
  const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy));
  vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);
  vec3 l=1.0-g;
  vec3 i1=min(g.xyz,l.zxy);
  vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;
  vec3 x2=x0-i2+C.yyy;
  vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(
    i.z+vec4(0.0,i1.z,i2.z,1.0))
    +i.y+vec4(0.0,i1.y,i2.y,1.0))
    +i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857;
  vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z);
  vec4 x_=floor(j*ns.z);
  vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy;
  vec4 y=y_*ns.x+ns.yyyy;
  vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);
  vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0;
  vec4 s1=floor(b1)*2.0+1.0;
  vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;
  vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);
  vec3 p1=vec3(a0.zw,h.y);
  vec3 p2=vec3(a1.xy,h.z);
  vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);
  m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
`;

/* ======== 隧道 Vertex Shader ======== */
const TUNNEL_VERTEX = `
varying vec2 vUv;
varying vec3 vPos;
void main(){
  vUv = uv;
  vPos = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/* ======== 隧道 Fragment Shader — 深蓝漩涡（参考图暗调风格） ======== */
const TUNNEL_FRAGMENT = `
uniform float uTime;
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform vec3 uColor3;

varying vec2 vUv;
varying vec3 vPos;

${SIMPLEX_NOISE_GLSL}

void main(){
  float theta = vUv.x * 6.28318;
  float z = vUv.y; // 0=近端, 1=远端

  // ---- Domain Warping: 有机流体扭曲 ----
  float warp1x = snoise(vec3(theta * 1.5, z * 2.0, uTime * 0.25)) * 0.5;
  float warp1z = snoise(vec3(theta * 1.5 + 100.0, z * 2.0, uTime * 0.25 + 50.0)) * 0.5;

  float warp2x = snoise(vec3((theta + warp1x) * 2.0, (z + warp1z) * 3.0, uTime * 0.35)) * 0.35;
  float warp2z = snoise(vec3((theta + warp1x) * 2.0 + 200.0, (z + warp1z) * 3.0, uTime * 0.35 + 70.0)) * 0.35;

  float wTheta = theta + warp1x + warp2x;
  float wZ = z + warp1z + warp2z;

  // ---- 漩涡能量流：低频大尺度流动 ----
  float energy1 = snoise(vec3(wTheta * 1.0, wZ * 3.0, uTime * 0.3)) * 0.5 + 0.5;
  float energy2 = snoise(vec3(wTheta * 1.5 + 50.0, wZ * 4.0 - uTime * 0.2, uTime * 0.25)) * 0.5 + 0.5;

  float energy = energy1 * 0.6 + energy2 * 0.4;

  // ---- 远端渐亮（隧道深处有光源） ----
  float depthGlow = smoothstep(0.0, 1.0, z);

  // ---- 总强度：增强亮度和对比度，参考星际穿越风格 ----
  float intensity = energy * 0.65 + depthGlow * 0.55;
  intensity = clamp(intensity, 0.0, 1.1);

  // ---- 颜色映射：深蓝 → 蓝 → 浅蓝 → 亮蓝白（以蓝色为主，少量紫色点缀） ----
  vec3 col = vec3(0.02, 0.04, 0.18); // 深蓝色底
  col = mix(col, vec3(0.1, 0.18, 0.5), smoothstep(0.1, 0.25, intensity)); // 深蓝色
  col = mix(col, vec3(0.2, 0.35, 0.75), smoothstep(0.25, 0.45, intensity)); // 中蓝色
  col = mix(col, vec3(0.35, 0.5, 0.9), smoothstep(0.45, 0.65, intensity)); // 浅蓝色（减少紫色）
  col = mix(col, vec3(0.55, 0.65, 0.95), smoothstep(0.65, 0.8, intensity)); // 亮蓝色
  col += vec3(0.9, 0.95, 1.0) * smoothstep(0.8, 0.95, intensity) * 1.3; // 白色高光（偏蓝）

  // ---- 边缘渐隐 ----
  float edgeFade = smoothstep(0.0, 0.1, z) * smoothstep(1.0, 0.9, z);

  // ---- 不透明度：更高透明度，增强发光感 ----
  float alpha = (0.22 + intensity * 0.68) * edgeFade;
  alpha *= 0.82;

  gl_FragColor = vec4(col, alpha);
}
`;

/* ======== 球形虫洞入口 Vertex Shader ======== */
const WORMHOLE_SPHERE_VERTEX = `
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldPos;
void main(){
  vUv = uv;
  vNormal = normalize(normalMatrix * normal);
  vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/* ======== 球形虫洞入口 Fragment Shader — 引力透镜效果 ======== */
const WORMHOLE_SPHERE_FRAGMENT = `
uniform float uTime;
varying vec3 vNormal;
varying vec3 vWorldPos;

${SIMPLEX_NOISE_GLSL}

void main(){
  // 视线方向
  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  
  // 菲涅尔效应：边缘更亮（引力透镜的光环）
  float fresnel = pow(1.0 - abs(dot(viewDir, vNormal)), 3.0);
  
  // 表面扭曲纹理
  float distort = snoise(vec3(vWorldPos.xy * 0.1, uTime * 0.3));
  float distort2 = snoise(vec3(vWorldPos.yz * 0.15 + uTime * 0.2, vWorldPos.x * 0.1));
  float surface = (distort + distort2) * 0.5;
  
  // 颜色：深蓝→蓝引力透镜光环（以蓝色为主）
  vec3 col = vec3(0.12, 0.15, 0.55); // 基底深蓝色
  col += vec3(0.3, 0.45, 0.95) * fresnel * 1.7; // 边缘亮蓝色
  col += vec3(0.4, 0.35, 0.8) * surface * 0.35; // 表面扭曲带少量蓝紫
  
  float alpha = fresnel * 0.85 + surface * 0.18;
  alpha = clamp(alpha, 0.0, 0.9);
  
  gl_FragColor = vec4(col, alpha);
}
`;

class SpaceEnvironment {
  constructor(scene) {
    this.scene = scene;
    this.starLayers = [];
    this.nebulae = [];
    this.tunnelParticles = [];
  }

  build(settings) {
    const starCount = Math.min(settings.star_count || 5000, 1500);

    this._buildStars(starCount);
    this._buildFog();
    this._buildWormholeEntrance(); // 球形虫洞入口
    this._buildWormholeTunnel();
    this._buildLightStreaks(); // 高速光线粒子
    this._buildVoidSphere(); // 隧道尽头黑色虚空球体
    this._buildExternalGalaxies(); // 虫洞外部的星系
    this._buildNebulae();
    this._buildAmbient();
  }

  /* ---------------- 星空 ---------------- */

  _buildStars(totalCount) {
    const layers = [
      { size: 2.2, ratio: 0.12, opacity: 1.0 },
      { size: 1.3, ratio: 0.3, opacity: 0.85 },
      { size: 0.7, ratio: 0.58, opacity: 0.7 },
    ];
    const range = 180;

    layers.forEach((layer) => {
      const count = Math.floor(totalCount * layer.ratio);
      const positions = new Float32Array(count * 3);

      for (let i = 0; i < count; i++) {
        positions[i * 3] = (Math.random() - 0.5) * 2 * range;
        positions[i * 3 + 1] = (Math.random() - 0.5) * 2 * range;
        positions[i * 3 + 2] = (Math.random() - 0.5) * 2 * range - 300;
      }

      const geo = new BufferGeometry();
      geo.setAttribute('position', new BufferAttribute(positions, 3));

      const mat = new PointsMaterial({
        color: 0xffffff,
        size: layer.size,
        sizeAttenuation: true,
        transparent: true,
        opacity: layer.opacity,
        depthWrite: false,
        fog: false,
      });

      const points = new Points(geo, mat);
      this.scene.add(points);
      this.starLayers.push(points);
    });
  }

  _buildFog() {
    this.scene.fog = new FogExp2(0x000008, 0.0006);
  }

  /* ---------------- 球形虫洞入口（引力透镜） ---------------- */

  _buildWormholeEntrance() {
    // 球形虫洞入口：位于 z=0，宇航员从这里进入
    const sphereGeo = new IcosahedronGeometry(30, 4); // 匹配隧道半径 28
    this.wormholeSphereMat = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0.0 },
      },
      vertexShader: WORMHOLE_SPHERE_VERTEX,
      fragmentShader: WORMHOLE_SPHERE_FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: FrontSide, // 从外面看
      fog: false,
    });

    const sphere = new Mesh(sphereGeo, this.wormholeSphereMat);
    sphere.position.set(0, 0, 30); // 对齐隧道近端入口
    this.scene.add(sphere);
    this.wormholeSphere = sphere;

    // 入口光环
    const ringGeo = new RingGeometry(25, 35, 64);
    const ringTex = this._makePortalTexture();
    const ringMat = new MeshBasicMaterial({
      map: ringTex,
      transparent: true,
      opacity: 0.55, // 从 0.4 提升到 0.55
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      fog: false,
    });
    const ring = new Mesh(ringGeo, ringMat);
    ring.position.set(0, 0, 30);
    ring.userData.baseOpacity = 0.55;
    ring.userData.phase = 0;
    this.scene.add(ring);
    this.entranceRing = ring;
  }

  _makePortalTexture() {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const cx = size / 2;

    const grad = ctx.createRadialGradient(cx, cx, size * 0.2, cx, cx, size * 0.5);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.25, 'rgba(40, 60, 180, 0.75)'); // 深蓝色内圈
    grad.addColorStop(0.45, 'rgba(80, 120, 240, 0.9)'); // 中蓝色
    grad.addColorStop(0.65, 'rgba(130, 100, 250, 0.95)'); // 蓝紫色
    grad.addColorStop(0.85, 'rgba(100, 80, 220, 0.6)'); // 紫色外圈
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new CanvasTexture(canvas);
    tex.colorSpace = SRGBColorSpace;
    return tex;
  }

  /* ---------------- 虫洞隧道 ---------------- */

  _buildWormholeTunnel() {
    const radius = 28; // 增大直径，让人更容易穿越
    const height = 900;
    const radialSeg = 64;
    const heightSeg = 120;

    const geo = new CylinderGeometry(radius, radius, height, radialSeg, heightSeg, true);

    this.wormholeMaterial = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0.0 },
        uColor1: { value: new Color(0x080820) },
        uColor2: { value: new Color(0x6a4ae0) }, // 更亮的紫色
        uColor3: { value: new Color(0xaaccff) }, // 更亮的蓝白色
      },
      vertexShader: TUNNEL_VERTEX,
      fragmentShader: TUNNEL_FRAGMENT,
      side: BackSide,
      transparent: true,
      depthWrite: false,
      fog: false,
    });

    const tunnel = new Mesh(geo, this.wormholeMaterial);
    tunnel.rotation.x = Math.PI / 2;
    tunnel.position.set(0, 0, -420);

    this.scene.add(tunnel);
    this.wormholeTunnel = tunnel;
  }

  /* ---------------- 高速光线粒子（星际穿越核心效果） ---------------- */

  _buildLightStreaks() {
    const count = 800;
    const positions = new Float32Array(count * 3);
    const tunnelLength = 900;
    const zCenter = -420;

    this._streakData = [];

    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const z = (Math.random() - 0.5) * tunnelLength + zCenter;
      const r = 5 + Math.random() * 13; // 适应隧道半径 22

      positions[i * 3] = Math.cos(theta) * r;
      positions[i * 3 + 1] = Math.sin(theta) * r;
      positions[i * 3 + 2] = z;

      this._streakData.push({
        theta: theta,
        r: r,
        speed: 25 + Math.random() * 45,
        baseOpacity: 0.4 + Math.random() * 0.3,
        phase: Math.random() * Math.PI * 2,
      });
    }

    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(positions, 3));

    const mat = new PointsMaterial({
      size: 1.2, // 稍微增大
      transparent: true,
      opacity: 0.7, // 提高不透明度
      blending: AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
      color: new Color(0xaabbff), // 蓝白色带微紫
      fog: false,
    });

    this.streakPoints = new Points(geo, mat);
    this.scene.add(this.streakPoints);
  }

  /* ---------------- 黑色虚空球体（隧道尽头的黑洞效果） ---------------- */

  _buildVoidSphere() {
    // 在隧道远端放置一个巨大的黑色球体，模拟参考图中的黑色虚空中心
    const voidGeo = new IcosahedronGeometry(55, 4);
    const voidMat = new MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.85,
      depthWrite: true,
      fog: false,
    });
    const voidSphere = new Mesh(voidGeo, voidMat);
    voidSphere.position.set(0, 0, -850); // 隧道远端
    this.scene.add(voidSphere);
    this.voidSphere = voidSphere;
  }

  /* ---------------- 虫洞外部星系 ---------------- */

  _buildExternalGalaxies() {
    // 在虫洞隧道外面（半径 > 30）添加不同大小和颜色的星系
    const galaxyCount = 15;
    
    for (let i = 0; i < galaxyCount; i++) {
      // 随机位置：确保在隧道外面
      const angle = Math.random() * Math.PI * 2;
      const distance = 35 + Math.random() * 80; // 距离中心 35-115
      const x = Math.cos(angle) * distance;
      const y = Math.sin(angle) * distance;
      const z = -100 - Math.random() * 1400; // Z 轴分布
      
      // 随机大小
      const size = 8 + Math.random() * 25; // 8-33
      
      // 随机颜色（不同星系）
      const colors = [
        0x6a8aff, // 蓝紫色
        0xff8866, // 橙红色
        0x88ffaa, // 青绿色
        0xffaa44, // 金黄色
        0xaa88ff, // 紫色
        0x66ddff, // 天蓝色
        0xff6688, // 粉红色
      ];
      const color = colors[Math.floor(Math.random() * colors.length)];
      
      // 创建星系（使用 Points）
      const particleCount = 50 + Math.floor(Math.random() * 100); // 50-150 个粒子
      const positions = new Float32Array(particleCount * 3);
      
      for (let j = 0; j < particleCount; j++) {
        const theta = Math.random() * Math.PI * 2;
        const r = Math.random() * size;
        const spreadZ = (Math.random() - 0.5) * size * 0.3;
        
        positions[j * 3] = x + Math.cos(theta) * r;
        positions[j * 3 + 1] = y + Math.sin(theta) * r;
        positions[j * 3 + 2] = z + spreadZ;
      }
      
      const geo = new BufferGeometry();
      geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
      
      const mat = new PointsMaterial({
        color: color,
        size: 1.5 + Math.random() * 2,
        transparent: true,
        opacity: 0.3 + Math.random() * 0.3, // 0.3-0.6（隐隐约约）
        blending: AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
        fog: false,
      });
      
      const galaxy = new Points(geo, mat);
      this.scene.add(galaxy);
      this.nebulae.push(galaxy); // 加入 nebulae 数组以便后续动画
    }
  }

  /* ---------------- 星云装饰 ---------------- */

  _buildNebulae() {
    const palettes = [
      ['rgba(70, 110, 255, 0.55)', 'rgba(30, 50, 140, 0.22)', 'rgba(0,0,0,0)'],
      ['rgba(150, 90, 255, 0.5)', 'rgba(70, 40, 150, 0.2)', 'rgba(0,0,0,0)'],
      ['rgba(60, 200, 220, 0.42)', 'rgba(20, 90, 120, 0.18)', 'rgba(0,0,0,0)'],
      ['rgba(255, 120, 80, 0.35)', 'rgba(120, 50, 40, 0.16)', 'rgba(0,0,0,0)'],
      ['rgba(90, 140, 255, 0.45)', 'rgba(40, 60, 160, 0.2)', 'rgba(0,0,0,0)'],
      ['rgba(200, 120, 255, 0.4)', 'rgba(90, 50, 140, 0.18)', 'rgba(0,0,0,0)'],
    ];

    const placements = [
      { pos: [-70, 25, -95], size: 190, rot: 0.4 },
      { pos: [80, -30, -160], size: 230, rot: -0.7 },
      { pos: [-90, -20, -260], size: 210, rot: 1.1 },
      { pos: [75, 35, -350], size: 250, rot: 2.0 },
      { pos: [-80, 15, -470], size: 220, rot: -1.4 },
      { pos: [60, -35, -580], size: 200, rot: 0.8 },
    ];

    placements.forEach((p, i) => {
      const tex = this._makeNebulaTexture(palettes[i % palettes.length]);
      const mat = new MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.35,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
        fog: false,
      });
      const geo = new PlaneGeometry(p.size, p.size);
      const mesh = new Mesh(geo, mat);
      mesh.position.set(...p.pos);
      mesh.rotation.set(
        Math.random() * Math.PI,
        p.rot,
        Math.random() * Math.PI
      );
      mesh.userData.spin = (Math.random() - 0.5) * 0.02;
      this.scene.add(mesh);
      this.nebulae.push(mesh);
    });
  }

  _makeNebulaTexture([inner, middle, outer]) {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createRadialGradient(
      size / 2, size / 2, 0,
      size / 2, size / 2, size / 2
    );
    grad.addColorStop(0, inner);
    grad.addColorStop(0.45, middle);
    grad.addColorStop(1, outer);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 26; i++) {
      const r = 6 + Math.random() * 26;
      const x = size * 0.2 + Math.random() * size * 0.6;
      const y = size * 0.2 + Math.random() * size * 0.6;
      const g2 = ctx.createRadialGradient(x, y, 0, x, y, r);
      g2.addColorStop(0, inner);
      g2.addColorStop(1, outer);
      ctx.fillStyle = g2;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new CanvasTexture(canvas);
    tex.colorSpace = SRGBColorSpace;
    return tex;
  }

  _buildAmbient() {
    const ambient = new AmbientLight(0x8899bb, 2.0);
    this.scene.add(ambient);

    const hemi = new HemisphereLight(0xccddff, 0x667788, 1.2);
    this.scene.add(hemi);

    const sun = new DirectionalLight(0xffffff, 2.5);
    sun.position.set(50, 80, 30);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 512;
    sun.shadow.mapSize.height = 512;
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far = 500;
    sun.shadow.camera.left = -50;
    sun.shadow.camera.right = 50;
    sun.shadow.camera.top = 50;
    sun.shadow.camera.bottom = -50;
    this.scene.add(sun);
  }

  /* ---------------- 帧更新 ---------------- */

  update(time, dt) {
    // 星空旋转
    this.starLayers.forEach((p, i) => {
      p.rotation.y += dt * 0.002 * (i + 1) * 0.5;
    });

    // 星云旋转
    this.nebulae.forEach((n) => {
      n.rotation.z += n.userData.spin * dt;
    });

    // 虫洞隧道 shader
    if (this.wormholeMaterial) {
      this.wormholeMaterial.uniforms.uTime.value = time;
    }
    // 隧道不再自动旋转，保持位置稳定

    // 球形入口 shader + 缓慢脉动
    if (this.wormholeSphereMat) {
      this.wormholeSphereMat.uniforms.uTime.value = time;
    }
    if (this.wormholeSphere) {
      const pulse = 1.0 + 0.03 * Math.sin(time * 0.8);
      this.wormholeSphere.scale.setScalar(pulse);
    }

    // 入口光环呼吸
    if (this.entranceRing) {
      const ringPulse = 0.7 + 0.3 * Math.sin(time * 1.5);
      this.entranceRing.material.opacity = this.entranceRing.userData.baseOpacity * ringPulse;
    }

    // 高速光线粒子：飞向宇航员（星际穿越核心效果）
    if (this.streakPoints && this._streakData) {
      const posArr = this.streakPoints.geometry.attributes.position.array;
      const zMin = -870;
      const zMax = 30;

      for (let i = 0; i < this._streakData.length; i++) {
        const d = this._streakData[i];
        // 沿 Z 轴正方向高速飞行（从远处飞向宇航员）
        posArr[i * 3 + 2] += d.speed * dt;
        
        // 循环回远处
        if (posArr[i * 3 + 2] > zMax) {
          posArr[i * 3 + 2] = zMin;
          d.theta = Math.random() * Math.PI * 2;
          d.r = 15 + Math.random() * 32;
          posArr[i * 3] = Math.cos(d.theta) * d.r;
          posArr[i * 3 + 1] = Math.sin(d.theta) * d.r;
        }
      }
      this.streakPoints.geometry.attributes.position.needsUpdate = true;

      // 整体呼吸：微弱的明暗变化
      this.streakPoints.material.opacity = 0.45 + 0.2 * Math.sin(time * 1.5);
    }
  }
}

XINGTU.SpaceEnvironment = SpaceEnvironment;

})();
