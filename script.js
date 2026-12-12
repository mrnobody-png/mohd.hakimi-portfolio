// ---------- SPACE BACKGROUND (versi lebih banyak bintang + smooth) ----------
const canvas = document.getElementById("bg");
const isMobile = innerWidth < 768;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 1000);
camera.position.z = 5;

const renderer = new THREE.WebGLRenderer({
  canvas,
  alpha: true,
  antialias: !isMobile,
  powerPreference: "high-performance",
});
const PIXEL_RATIO = Math.min(devicePixelRatio, isMobile ? 1.5 : 2);
renderer.setPixelRatio(PIXEL_RATIO);
renderer.setSize(innerWidth, innerHeight);

// ---------- Glow texture (untuk nebula & planet) ----------
function makeGlow(color) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, color);
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// ---------- BINTANG (shader, twinkle setiap bintang) ----------
const starUniforms = {
  uTime: { value: 0 },
  uPixelRatio: { value: PIXEL_RATIO },
};

const starMaterial = new THREE.ShaderMaterial({
  uniforms: starUniforms,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  vertexShader: `
    attribute float aSize;
    attribute float aPhase;
    attribute vec3 aColor;
    uniform float uTime;
    uniform float uPixelRatio;
    varying vec3 vColor;
    varying float vAlpha;
    void main() {
      vColor = aColor;
      vAlpha = 0.55 + 0.45 * sin(uTime * 1.6 + aPhase);
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = aSize * uPixelRatio * (100.0 / -mv.z);
      gl_Position = projectionMatrix * mv;
    }
  `,
  fragmentShader: `
    varying vec3 vColor;
    varying float vAlpha;
    void main() {
      float d = distance(gl_PointCoord, vec2(0.5));
      float a = pow(smoothstep(0.5, 0.0, d), 1.6);
      gl_FragColor = vec4(vColor, a * vAlpha);
    }
  `,
});

function createStars(count, minR, maxR) {
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const phase = new Float32Array(count);
  const palette = [0xffffff, 0xaec6ff, 0xffe9c4, 0xc9a8ff, 0x9fd8ff].map(
    (h) => new THREE.Color(h)
  );

  for (let i = 0; i < count; i++) {
    // taburan bentuk sfera supaya bintang ada di semua arah
    const r = minR + Math.random() * (maxR - minR);
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    pos[i * 3]     = r * Math.sin(phi) * Math.cos(theta);
    pos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    pos[i * 3 + 2] = r * Math.cos(phi);

    const c = palette[(Math.random() * palette.length) | 0];
    col.set([c.r, c.g, c.b], i * 3);

    // kebanyakan kecil, sedikit sahaja yang besar & terang
    size[i] = 0.6 + Math.pow(Math.random(), 4) * 4.5;
    phase[i] = Math.random() * Math.PI * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  geo.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));

  const points = new THREE.Points(geo, starMaterial);
  points.frustumCulled = false;
  scene.add(points);
  return points;
}

const K = isMobile ? 0.4 : 1; // kurangkan bintang pada telefon
const starsFar  = createStars(9000 * K, 60, 120);
const starsMid  = createStars(4000 * K, 35, 70);
const starsNear = createStars(1500 * K, 15, 40);

// ---------- NEBULA ----------
function addNebula(color, x, y, z, scale) {
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: makeGlow(color),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  s.position.set(x, y, z);
  s.scale.set(scale, scale, 1);
  scene.add(s);
  return s;
}
addNebula("rgba(124,92,255,0.35)", -8, 4, -20, 30);
addNebula("rgba(255,80,160,0.20)", 10, -5, -25, 35);
addNebula("rgba(40,140,255,0.25)", 0, 8, -30, 40);
addNebula("rgba(120,255,220,0.10)", -12, -8, -35, 45);

// ---------- PLANET ----------
scene.add(new THREE.AmbientLight(0x404060, 0.8));
const sun = new THREE.PointLight(0xffffff, 1.5);
sun.position.set(10, 5, 10);
scene.add(sun);

const planet = new THREE.Mesh(
  new THREE.SphereGeometry(1.6, 48, 48),
  new THREE.MeshStandardMaterial({ color: 0x3b2a8f, roughness: 0.9 })
);
planet.position.set(5, -2, -6);
scene.add(planet);

const atmosphere = new THREE.Sprite(
  new THREE.SpriteMaterial({
    map: makeGlow("rgba(124,92,255,0.6)"),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
);
atmosphere.position.copy(planet.position);
atmosphere.scale.set(6, 6, 1);
scene.add(atmosphere);

// ---------- SHOOTING STARS (jalur gradient, nampak jelas) ----------
const POOL_SIZE = 6;
const shooters = [];

const shooterVertex = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const shooterFragment = `
  varying vec2 vUv;
  uniform float uOpacity;
  uniform vec3 uColor;
  void main() {
    // vUv.x: 0 = hujung ekor, 1 = kepala
    float tail = pow(vUv.x, 3.0);
    // nipis di tepi, tebal di tengah
    float edge = 1.0 - abs(vUv.y - 0.5) * 2.0;
    edge = pow(edge, 1.5);
    // kepala bersinar terang
    float head = smoothstep(0.92, 1.0, vUv.x) * 1.5;
    float a = (tail + head) * edge * uOpacity;
    vec3 col = mix(uColor, vec3(1.0), head);
    gl_FragColor = vec4(col, a);
  }
`;

for (let i = 0; i < POOL_SIZE; i++) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color(0x9fd0ff) },
    },
    vertexShader: shooterVertex,
    fragmentShader: shooterFragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.visible = false;
  mesh.userData = { life: 0, vx: 0, vy: 0 };
  scene.add(mesh);
  shooters.push(mesh);
}

let nextShot = 1; // saat

function fireShootingStar() {
  const s = shooters.find((m) => !m.visible);
  if (!s) return;

  // kira saiz kawasan yang kelihatan pada z = -10
  const dist = camera.position.z + 10;
  const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * dist;
  const halfW = halfH * camera.aspect;

  // mula dari bahagian atas / kanan skrin
  const x = (Math.random() * 1.2 - 0.1) * halfW;
  const y = halfH * (0.3 + Math.random() * 0.8);
  s.position.set(x, y, -10);

  // arah: ke kiri bawah, sudut sedikit rawak
  const angle = Math.PI + 0.25 + Math.random() * 0.35; // ~ kiri-bawah
  const speed = 28 + Math.random() * 14;
  s.userData.vx = Math.cos(angle) * speed;
  s.userData.vy = Math.sin(angle) * speed;
  s.userData.life = 1;

  // kepala menghala ke arah gerakan
  s.rotation.z = angle;

  // panjang & tebal jalur
  const length = 5 + Math.random() * 5;
  s.scale.set(length, 0.07 + Math.random() * 0.05, 1);

  s.visible = true;
}

// ---------- MOUSE + SCROLL (nilai disasarkan, kemudian dilicinkan) ----------
const target = { x: 0, y: 0, scroll: 0 };
const smooth = { x: 0, y: 0, scroll: 0 };

addEventListener("pointermove", (e) => {
  target.x = (e.clientX / innerWidth - 0.5) * 2;
  target.y = (e.clientY / innerHeight - 0.5) * 2;
});
addEventListener("scroll", () => (target.scroll = scrollY), { passive: true });

// ---------- LOOP ----------
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  if (document.hidden) return; // jangan render bila tab tersembunyi

  // delta time, dihadkan supaya tidak "lompat" selepas tukar tab
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  starUniforms.uTime.value = t;

  // lerp bebas FPS (sentiasa sama lajunya pada 60Hz atau 144Hz)
  const ease = 1 - Math.exp(-4 * dt);
  smooth.x      += (target.x - smooth.x) * ease;
  smooth.y      += (target.y - smooth.y) * ease;
  smooth.scroll += (target.scroll - smooth.scroll) * ease;

  // bintang berputar perlahan, lapisan dekat lebih laju (kesan kedalaman)
  starsFar.rotation.y  += 0.004 * dt;
  starsMid.rotation.y  += 0.008 * dt;
  starsNear.rotation.y += 0.014 * dt;
  starsNear.rotation.x  = smooth.y * 0.03;

  planet.rotation.y += 0.1 * dt;
  planet.position.y = -2 + Math.sin(t * 0.3) * 0.15; // terapung perlahan
  atmosphere.position.y = planet.position.y;

  // kamera ikut mouse & scroll dengan lembut
  camera.position.x = smooth.x * 0.6;
  camera.position.y = -smooth.y * 0.4 - smooth.scroll * 0.002;
  camera.lookAt(0, camera.position.y * 0.4, 0);

    // bintang jatuh
  nextShot -= dt;
  if (nextShot <= 0) {
    fireShootingStar();
    if (Math.random() > 0.7) fireShootingStar(); // kadang-kadang 2 serentak
    nextShot = 1 + Math.random() * 2.5;
  }
  for (const s of shooters) {
    if (!s.visible) continue;
    s.position.x += s.userData.vx * dt;
    s.position.y += s.userData.vy * dt;
    s.userData.life -= dt * 0.85;

    // fade in laju, fade out perlahan
    const l = s.userData.life;
    s.material.uniforms.uOpacity.value = Math.min(l * 3, 1) * Math.min(l * 1.5, 1);

    if (l <= 0) s.visible = false;
  }

  renderer.render(scene, camera);
}
animate();

// ---------- RESPONSIVE ----------
let resizeTimer;
addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  }, 150);
});

// ---------- SCROLL REVEAL ----------
const revealObserver = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("show");
        revealObserver.unobserve(entry.target); // sekali sahaja
      }
    });
  },
  { threshold: 0.15 }
);
document.querySelectorAll(".reveal").forEach((el) => revealObserver.observe(el));

// ---------- ICON ----------
lucide.createIcons();

// ---------- EFEK MENAIP ----------
const words = ["Creative Fullstack Developer", "Web Enthusiast", "UiTM Segamat Student"];
const typed = document.getElementById("typed");
let w = 0, c = 0, deleting = false;

function type() {
  const word = words[w];
  typed.textContent = word.slice(0, c);

  if (!deleting && c < word.length) {
    c++;
    setTimeout(type, 90);
  } else if (!deleting) {
    deleting = true;
    setTimeout(type, 1500);          // berhenti sekejap bila habis menaip
  } else if (c > 0) {
    c--;
    setTimeout(type, 45);
  } else {
    deleting = false;
    w = (w + 1) % words.length;      // pergi perkataan seterusnya
    setTimeout(type, 300);
  }
}
type();

// ---------- BADGE PHYSICS (jatuh + berayun + boleh diseret) ----------
const badgeWrap = document.querySelector(".badge-wrap");

if (badgeWrap) {
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  let angle = 0;      // sudut ayunan (darjah)
  let angVel = 0;     // kelajuan ayunan
  let y = reduceMotion ? 0 : -900;  // kedudukan menegak (mula di atas skrin)
  let yVel = 0;
  let landed = reduceMotion;
  let dragging = false;
  let dragAngle = 0;

  const GRAVITY = 2600;  // jatuh lebih laju bila naik
  const STIFF   = 40;    // kekuatan tarikan balik ke tengah
  const DAMP    = 1.1;   // makin besar, makin cepat berhenti

  // ----- seret dengan mouse / jari -----
  badgeWrap.addEventListener("pointerdown", (e) => {
    if (!landed) return;
    dragging = true;
    badgeWrap.setPointerCapture(e.pointerId);
  });

  badgeWrap.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    // titik gantung = tengah atas kad (tak terkesan oleh putaran)
    const pivotX = badgeWrap.offsetLeft + badgeWrap.offsetWidth / 2 - scrollX;
    const pivotY = badgeWrap.offsetTop - scrollY;
    const dx = e.clientX - pivotX;
    const dy = Math.max(e.clientY - pivotY, 50);
    const deg = -Math.atan2(dx, dy) * 180 / Math.PI;
    dragAngle = Math.max(-70, Math.min(70, deg)); // had sudut
  });

  const release = () => (dragging = false);
  badgeWrap.addEventListener("pointerup", release);
  badgeWrap.addEventListener("pointercancel", release);

  // ----- loop fizik -----
  let last = performance.now();

  function swingLoop(now) {
    requestAnimationFrame(swingLoop);
    const dt = Math.min((now - last) / 1000, 0.033);
    last = now;
    if (dt <= 0) return;

    // 1) jatuh dari atas
    if (!landed) {
      yVel += GRAVITY * dt;
      y += yVel * dt;
      if (y >= 0) {
        y = 0;
        landed = true;
        // hentakan bila sampai -> mula berayun besar
        angVel = (Math.random() < 0.5 ? -1 : 1) * 120;
      }
    }

    // 2) ayunan bandul
    if (dragging) {
      const prev = angle;
      angle += (dragAngle - angle) * Math.min(1, dt * 20);
      angVel = (angle - prev) / dt;   // simpan kelajuan, jadi bila dilepas kad "terbang"
    } else {
      const acc = -STIFF * angle - DAMP * angVel;
      angVel += acc * dt;
      angle += angVel * dt;
    }

    badgeWrap.style.transform = `translateY(${y}px) rotate(${angle}deg)`;
  }
  requestAnimationFrame(swingLoop);
}

// ---------- NOMBOR NAIK (COUNT UP) ----------
const countObserver = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    if (!entry.isIntersecting) return;
    const el = entry.target;
    const goal = +el.dataset.count;
    let n = 0;
    const timer = setInterval(() => {
      n++;
      el.textContent = n;
      if (n >= goal) clearInterval(timer);
    }, 350);
    countObserver.unobserve(el);
  });
}, { threshold: 0.6 });

document.querySelectorAll(".stat-num").forEach((el) => countObserver.observe(el));

// ---------- TAB PORTFOLIO ----------
const tabButtons = document.querySelectorAll(".tab");
const tabPanels  = document.querySelectorAll(".panel");

tabButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    tabButtons.forEach((b) => b.classList.remove("active"));
    tabPanels.forEach((p) => p.classList.remove("active"));

    btn.classList.add("active");
    document.getElementById(btn.dataset.tab).classList.add("active");
  });
});

// ---------- BORANG HUBUNGI (Formspree) ----------
const contactForm = document.getElementById("contactForm");
const formStatus  = document.getElementById("formStatus");

contactForm.addEventListener("submit", async (e) => {
  e.preventDefault();                       // jangan reload page
  const sendBtn = contactForm.querySelector("button");
  sendBtn.disabled = true;
  formStatus.textContent = "Menghantar...";

  try {
    const res = await fetch(contactForm.action, {
      method: "POST",
      body: new FormData(contactForm),
      headers: { Accept: "application/json" },
    });
    if (!res.ok) throw new Error("gagal");
    formStatus.textContent = "Mesej dihantar. Terima kasih!";
    contactForm.reset();
  } catch (err) {
    formStatus.textContent = "Gagal hantar. Cuba lagi sekejap.";
  }
  sendBtn.disabled = false;
});

// ---------- COMMENT (Firebase Firestore, dikongsi semua orang) ----------
const firebaseConfig = {
  apiKey: "AIzaSyBBphm8_imAV5Oz1k4ZWQsMN788T9deDP0",
  authDomain: "mhdhakimi-portfolio.firebaseapp.com",
  projectId: "mhdhakimi-portfolio",
  storageBucket: "mhdhakimi-portfolio.firebasestorage.app",
  messagingSenderId: "695182925559",
  appId: "1:695182925559:web:adb298eb8856ddb3a63df2",
};
firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

const commentForm  = document.getElementById("commentForm");
const commentList  = document.getElementById("commentList");
const commentCount = document.getElementById("commentCount");
let comments = [];

function timeAgo(ts) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return "baru sahaja";
  if (s < 3600) return Math.floor(s / 60) + " minit lalu";
  if (s < 86400) return Math.floor(s / 3600) + " jam lalu";
  return Math.floor(s / 86400) + " hari lalu";
}

function renderComments() {
  commentList.innerHTML = "";
  commentCount.textContent = "(" + comments.length + ")";

  if (comments.length === 0) {
    const empty = document.createElement("p");
    empty.className = "cm-empty";
    empty.textContent = "Belum ada komentar. Jadi yang pertama!";
    commentList.appendChild(empty);
    return;
  }

  comments.forEach((c) => {
    const box = document.createElement("div");
    box.className = "comment";

    const avatar = document.createElement("div");
    avatar.className = "cm-avatar";
    avatar.textContent = c.name.charAt(0).toUpperCase();

    const body = document.createElement("div");
    body.className = "cm-body";

    const top = document.createElement("div");
    top.className = "cm-top";
    const nameEl = document.createElement("strong");
    nameEl.textContent = c.name;
    const timeEl = document.createElement("span");
    timeEl.className = "cm-time";
    timeEl.textContent = timeAgo(c.time);
    top.append(nameEl, timeEl);

    const textEl = document.createElement("p");
    textEl.className = "cm-text";
    textEl.textContent = c.text;

    body.append(top, textEl);
    box.append(avatar, body);
    commentList.appendChild(box);
  });
}

// dengar perubahan secara langsung (komen baru muncul sendiri)
db.collection("comments")
  .orderBy("time", "desc")
  .limit(100)
  .onSnapshot(
    (snap) => {
      comments = snap.docs.map((d) => d.data());
      renderComments();
    },
    (err) => {
      console.error("Firestore:", err);
      commentList.textContent = "Komen tidak dapat dimuatkan.";
    }
  );

// hantar komen baru
commentForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = document.getElementById("cmName").value.trim();
  const text = document.getElementById("cmText").value.trim();
  if (!name || !text) return;

  const btn = commentForm.querySelector("button");
  btn.disabled = true;
  try {
    await db.collection("comments").add({ name, text, time: Date.now() });
    commentForm.reset();
  } catch (err) {
    console.error("Firestore:", err);
    alert("Komen gagal dihantar. Cuba lagi sekejap.");
  }
  btn.disabled = false;
});

