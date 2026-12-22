import * as THREE from 'three';
import { lenis } from './lenis';
import imgLogo from '../assets/images/text.png';
import modelPsx from '../assets/models/we2002model_centered.glb';
import modelSeraph from '../assets/models/angel_marble_optimized_centered.glb';
import { EffectComposer, OutputPass, RenderPass, RGBShiftShader, SavePass, ShaderPass, UnrealBloomPass } from 'three/examples/jsm/Addons.js';
import { byRect } from './fx/byRect';
import { loadGLB, loadTexture } from './loaders';
import { CGAShader } from './fx/FxCGA';
import { BadTVShader } from './shaders/BadTVShader';
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';

import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';

import asciiShader from '../scripts/shaders/ascii.frag';
import fxSceneMixShader from '../scripts/shaders/fx.scene.mix.frag';
import defaultVertex from '../scripts/shaders/default.vert';
import { GhostShader } from './shaders/GhostShader';

const artImages = import.meta.glob('../assets/images/art/*.{png,jpg,jpeg,webp}', {
  eager: true,
  import: 'default'
});
const artUrls = Object.values(artImages);

gsap.registerPlugin(ScrollTrigger, SplitText);

const LAYER = {
  LOGO: 1,
  PSX: 2,
  SERAPH: 3,
  GALLERY: 4
};

// Effect settings for the merged FX chain: *_LOGO applies outside the PSX marker's
// rectangle, *_PSX inside it (see fx/byRect.js). Tweak the looks here.
const C = (hex) => new THREE.Color(hex);
const CGA_LOGO = { colLight: C('#00a1ff'), colDark: C('#0000ff'), colWhite: C('#ffffff'), scale: 2, amount: 1.2 };
const CGA_PSX = { colLight: C('#ffffff'), colDark: C('#0000ff'), colWhite: C('#0000ff'), scale: 2, amount: 0.095 };
const TV_LOGO = { distortion: 0.1, distortion2: 0.05 };
const TV_PSX = { distortion: 0.1, distortion2: 0.02 };
const RGB_LOGO = { amount: 0.002 };
const RGB_PSX = { amount: 0 }; // the psx chain never had RGB shift
const TRAIL_OUTSIDE = { trail: 3, tint: C('#ffffff') };
const TRAIL_PSX = { trail: 0.88, tint: C('#0237f8') };
// 37f802, 0237f8

export default class MainScreen {
  constructor(options) {
    this.container = options.dom;
    this.sizes = { width: window.innerWidth, height: window.innerHeight };
    this.clock = new THREE.Clock();

    this.scene = new THREE.Scene();
    this.lenis = lenis

    this.perspective = 600;

    this.logoDom = document.querySelector('#logotext h2');
    this.psxDom = document.querySelector('#model-target');
    this.seraphDOM = document.querySelector('#model-divine');
    //this.headerStickyDom = document.getElementById('header-sticky-wrapper');
    this.logoPlane = null;
    this.logoTexture = null;

    this.psxModel = null;
    this.psxMixer = null;
    this.psxSize = null;
    this.psxRect = new THREE.Vector4(); // empty until the model loads: everything uses the logo's values

    this.seraphModel = null;
    this.seraphSize = null;

    // GSAP code
    //gsap.ticker.add((time) => this.lenis.raf(time * 1000));
    //gsap.ticker.lagSmoothing(0);

    //this.setupTextAnimation();

    this.initCamera();
    this.initRenderer();
    this.initLogo();
    this.initPsx();
    this.initSeraph();
    this.initGallery();
    this.initFX();
    this.addEventListeners();
    this.renderer.setAnimationLoop(() => this.animate());
  }

  // TODO: Check in case you want to use a similar effect,
  // otherwise delete it!
  setupTextAnimation() {
    let split = new SplitText('.lyrics--large', { type: 'chars, lines, words' });

    gsap.from(split.chars, {
      yPercent: 50,
      opacity: 0,
      stagger: 0.1,
      ease: "expo.out",
      scrollTrigger: {
        trigger: '.lyrics--large',
        start: 'top 70%',
        markers: false,
        toggleActions: "play none none reverse"
      }
    })
  }

  initCamera() {
    // Create with any initial values; we'll set the real ones in updateCamera()
    this.camera = new THREE.PerspectiveCamera(50, 1, 1, 1000);
    this.camera.position.z = this.perspective;
    this.updateCamera();
  }

  updateCamera() {
    const fov = 2 * Math.atan((this.sizes.height / 2) / this.perspective) * (180 / Math.PI);

    this.camera.fov = fov;
    this.camera.aspect = this.sizes.width / this.sizes.height;
    this.camera.position.z = this.perspective;
    this.camera.updateProjectionMatrix();
  }

  initRenderer() {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.container, alpha: true });
    this.renderer.setSize(this.sizes.width, this.sizes.height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.autoClear = false;
  }

  async initLogo() {
    if (!this.logoDom) return;

    const texture = await loadTexture(imgLogo.src);
    texture.minFilter = THREE.LinearFilter;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = false;

    this.logoTexture = texture;

    const geometry = new THREE.PlaneGeometry(1, 1);
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
    });

    this.logoPlane = new THREE.Mesh(geometry, material);
    this.logoPlane.position.z = 0; // Important for the 1:1 mapping assumption

    this.logoPlane.layers.set(LAYER.LOGO);

    this.scene.add(this.logoPlane);

    this.syncLogoToDOM();
  }

  syncLogoToDOM() {
    if (!this.logoPlane || !this.logoDom || !this.logoTexture) return;

    const bounds = this.logoDom.getBoundingClientRect();

    // Because the FOV trick, world units at z=0 map 1:1 to CSS pixels.
    this.logoPlane.scale.set(bounds.width, bounds.height, 1);

    this.logoPlane.position.x = bounds.left - this.sizes.width / 2 + bounds.width / 2;
    this.logoPlane.position.y = -bounds.top + this.sizes.height / 2 - bounds.height / 2;

    //this.gridHelper.position.y = this.planeLogo.position.y*0.85;

    this.applyCoverUV(this.logoTexture, bounds.width, bounds.height);
  }

  applyCoverUV(texture, planeW, planeH) {
    const imageAspect = texture.image.width / texture.image.height;
    const planeAspect = planeW / planeH;

    texture.repeat.set(1, 1);
    texture.offset.set(0, 0);

    if (planeAspect > imageAspect) {
      // Crop top/bottom
      const ratio = imageAspect / planeAspect; // < 1
      texture.repeat.set(1, ratio);
      texture.offset.set(0, (1 - ratio) / 2);
    } else {
      // Crop left/right
      const ratio = planeAspect / imageAspect; // < 1
      texture.repeat.set(ratio, 1);
      texture.offset.set((1 - ratio) / 2, 0);
    }
  }

  async initPsx() {
    const glb = await loadGLB(modelPsx, 'psx');
    this.psxModel = glb;

    // calculate here, otherwise you will get jittering!
    const box = new THREE.Box3().setFromObject(glb.scene);
    const size = new THREE.Vector3();
    box.getSize(size);
    this.psxSize = size;

    const wireframeMaterial = new THREE.MeshBasicMaterial({
      color: 0x0000ff,
      wireframe: true
    });
    this.psxModel.scene.traverse(function (child) {
      if (child.isMesh) {
        child.material = wireframeMaterial;
        child.layers.set(LAYER.PSX)
      }
    })
    this.scene.add(this.psxModel.scene);
    this.syncPsxToDOM();

    this.psxMixer = new THREE.AnimationMixer(this.psxModel.scene);
    this.psxMixer.clipAction(this.psxModel.animations[0]).play();
  }

  syncPsxToDOM() {
    if (!this.psxDom || !this.psxModel) return;

    const bounds = this.psxDom.getBoundingClientRect();

    // const center = new THREE.Vector3();
    // box.getCenter(center);
    // this.psxModel.scene.position.sub(center);

    const scale = bounds.height * 0.8 / this.psxSize.y;
    this.psxModel.scene.scale.set(scale,scale,scale);
    //this.psxModel.scene.position.y = -scale;

    this.psxModel.scene.position.x = bounds.left - this.sizes.width / 2 + bounds.width / 2;
    this.psxModel.scene.position.y = (-bounds.top + this.sizes.height / 2 - bounds.height / 2);
    // PSX marker in uv space (0..1, y up): the merged FX chain reads this every frame
    const { width: W, height: H } = this.sizes;
    this.psxRect.set(bounds.left / W, 1 - bounds.bottom / H, bounds.right / W, 1 - bounds.top / H);

  }

  async initSeraph() {
    const glb = await loadGLB(modelSeraph, 'seraph');
    this.seraphModel = glb;

    const box = new THREE.Box3().setFromObject(this.seraphModel.scene);
    const size = new THREE.Vector3();
    box.getSize(size);
    this.seraphSize = size;

    this.seraphModel.scene.traverse((child) => {
      if(child.isMesh) {
        child.material = new THREE.MeshStandardMaterial();
        child.layers.set(LAYER.SERAPH);
      }
    });
    this.scene.add(this.seraphModel.scene);
    this.syncSeraphToDOM();
    const light1 = new THREE.AmbientLight(0xffffff, 0.77);
    light1.layers.set(LAYER.SERAPH);
    this.scene.add(light1);

    this.light2 = new THREE.DirectionalLight(0xffffff, 3.5);
    this.light2.position.set(0.5,0,0.866);
    this.light2.layers.set(LAYER.SERAPH);
    this.scene.add(this.light2);
    this.scene.add(this.light2.target);
    this.light2.target.position.copy(this.seraphModel.scene.position);
  }

  syncSeraphToDOM() {
    if (!this.seraphDOM || !this.seraphModel) return;

    const bounds = this.seraphDOM.getBoundingClientRect();

    const scale = bounds.height / this.seraphSize.y;
    this.seraphModel.scene.scale.set(scale,scale,scale);

    this.seraphModel.scene.position.x = bounds.left - this.sizes.width / 2 + bounds.width / 2;
    this.seraphModel.scene.position.y = (-bounds.top + this.sizes.height / 2 - bounds.height / 2);

    if(this.light2) this.light2.target.position.copy(this.seraphModel.scene.position);
    if(this.gallery) {
      this.gallery.position.copy(this.seraphModel.scene.position);
      this.gallery.position.z = 100;
    }

  }

  initGallery() {
    const itemSize = 100;
    const numItems = artUrls.length;
    const radius = 300;

    const geometry = new THREE.PlaneGeometry(itemSize, itemSize);
    this.gallery = new THREE.Group();

    artUrls.forEach((url, i) => {
      loadTexture(url.src).then((texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        const theta = (i/numItems) * Math.PI * 2;
        const plane = new THREE.Mesh(
          geometry,
          new THREE.MeshBasicMaterial({map: texture, side: THREE.DoubleSide})
        );
        plane.position.set(radius * Math.cos(theta), 0, radius * Math.sin(theta));
        plane.lookAt(0,0,0);
        plane.layers.set(LAYER.GALLERY);
        this.gallery.add(plane);
      });
    });
    this.scene.add(this.gallery);
  }

  initFX() {
    // Device pixel ratio (already capped in initRenderer). EffectComposer sizes its own
    // buffers at CSS size * pr, so anything we create by hand (depth RTs) or any shader
    // that needs the size of one real texel (FXAA) must use `size * pr` to match.
    // CGA and ASCII resolution uniforms stay in CSS px on purpose: they only use ratios,
    // and their look is tied to CSS width.
    const pr = this.renderer.getPixelRatio();
    this.initLogoPsxFX();
    this.initSeraphGalleryFX(pr);
    this.initFinalFX();
  }

  initLogoPsxFX() {
    // One chain for logo + PSX. byRect() makes each effect use the logo's values outside the
    // PSX marker's rectangle and the PSX's inside it. Assumes logo and PSX never overlap on screen.
    // Ghost trail (shaders/GhostShader.js): each frame is drawn over a faded copy of the previous
    // one (savePass keeps it). Trail length and color are set per region in TRAIL_OUTSIDE / TRAIL_PSX.
    // No FXAA: it smears the thin PSX wireframe.
    this.composer = new EffectComposer(this.renderer);
    this.composer.renderToScreen = false;

    this.badTVPass = new ShaderPass(byRect(BadTVShader, this.psxRect, TV_LOGO, TV_PSX));
    this.cgaPass = new ShaderPass(byRect(CGAShader, this.psxRect, CGA_LOGO, CGA_PSX));
    const rgbShiftPass = new ShaderPass(byRect(RGBShiftShader, this.psxRect, RGB_LOGO, RGB_PSX));

    // Ghost trail: current image over a faded copy of the previous frame
    const savePass = new SavePass();
    const ghostPass = new ShaderPass(byRect(GhostShader, this.psxRect, TRAIL_OUTSIDE, TRAIL_PSX));
    ghostPass.uniforms.rect.value = this.psxRect;
    ghostPass.uniforms.tOld.value = savePass.renderTarget.texture;

    // ShaderPass clones its uniforms, so point each copy back at the live rectangle
    [this.badTVPass, this.cgaPass, rgbShiftPass].forEach(p => (p.uniforms.rect.value = this.psxRect));

    this.badTVPass.uniforms.rollSpeed.value = 0; // 0.99 and remove -time2 in the shader
    this.cgaPass.uniforms.resolution.value.set(this.sizes.width, this.sizes.height);

    const bloom = new UnrealBloomPass(new THREE.Vector2(this.sizes.width, this.sizes.height), 0.12, 0.0, 0.0);

    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(ghostPass);
    this.composer.addPass(this.badTVPass);
    this.composer.addPass(this.cgaPass);
    this.composer.addPass(savePass);
    this.composer.addPass(rgbShiftPass);
    this.composer.addPass(bloom);

    // const gui = new GUI();
    // const bloomFolder = gui.addFolder('UnrealBloomPass');
    // bloomFolder.add(bloom, 'strength', 0, 3, 0.01);
    // bloomFolder.add(bloom, 'radius', 0, 1, 0.01);
    // bloomFolder.add(bloom, 'threshold', 0, 1.5, 0.01);

    // const toneFolder = gui.addFolder('Tone Mapping');
    // toneFolder.add(this.renderer, 'toneMappingExposure', 0.1, 2.5, 0.01);
  }

  initSeraphGalleryFX(pr) {
    const renderPass = new RenderPass(this.scene, this.camera);
    const depthRT = () => new THREE.WebGLRenderTarget(this.sizes.width * pr, this.sizes.height * pr, {
      type: THREE.HalfFloatType,
      depthTexture: new THREE.DepthTexture(this.sizes.width * pr, this.sizes.height * pr)
    });

    this.asciiFxMaterial = new THREE.ShaderMaterial({
      uniforms: {
        u_time: { value: 0 },
        u_texture: { value: null },
        u_resolution: { value: new THREE.Vector4(this.sizes.width, this.sizes.height,1,1) },
        u_cells: { value: 300 }
      },
      vertexShader: defaultVertex,
      fragmentShader: asciiShader
    });
    this.asciiFxPass = new ShaderPass(this.asciiFxMaterial, 'u_texture');

    this.asciiFxComposer = new EffectComposer(this.renderer, depthRT());
    this.asciiFxComposer.renderToScreen = false;
    this.asciiFxComposer.addPass(renderPass);
    this.asciiFxComposer.addPass(this.asciiFxPass);

    this.galleryComposer = new EffectComposer(this.renderer, depthRT());
    this.galleryComposer.renderToScreen = false;
    this.galleryComposer.addPass(new RenderPass(this.scene, this.camera));
  }

  initFinalFX() {
    this.mixPass = new ShaderPass(
      new THREE.ShaderMaterial({
        uniforms: {
          fxTexture: { value: null },
          asciiFxColor: { value: null },
          asciiFxDepth: { value: null },
          galleryColor: { value: null },
          galleryDepth: { value: null }
        },
        vertexShader: defaultVertex,
        fragmentShader: fxSceneMixShader
      })
    );

    const outputPass = new OutputPass();
    this.finalComposer = new EffectComposer(this.renderer);
    this.finalComposer.addPass(this.mixPass);
    this.finalComposer.addPass(outputPass);
  }

  addEventListeners() {
    window.addEventListener('resize', this.onResize.bind(this));

    this.lenis.on('scroll', () => {
      ScrollTrigger.update();
      this.syncLogoToDOM();
      this.syncPsxToDOM();
      this.syncSeraphToDOM();
    });
  }

  onResize() {
    this.sizes.width = window.innerWidth;
    this.sizes.height = window.innerHeight;

    this.updateCamera();

    this.renderer.setSize(this.sizes.width, this.sizes.height);

    // Real resize
    const { width: w, height: h} = this.sizes;
    const pr = this.renderer.getPixelRatio();

    [
      this.composer,
      this.asciiFxComposer, this.galleryComposer,
      this.finalComposer
    ].forEach(c => c.setSize(w, h));

    // composer.setSize (above) resizes color buffers but not depth textures (RenderTarget.setSize skips them)
    [this.asciiFxComposer, this.galleryComposer].forEach(c => {
      [c.renderTarget1, c.renderTarget2].forEach(rt => {
        rt.depthTexture.image.width = w * pr;
        rt.depthTexture.image.height = h * pr;
      });
    });

    this.asciiFxMaterial.uniforms.u_resolution.value.set(w, h, 1, 1);
    this.cgaPass.uniforms.resolution.value.set(w, h);

    // Ensure layout has settled before reading bounds
    window.requestAnimationFrame(() => {
      if (this.lenis) this.lenis.resize();
      ScrollTrigger.refresh();
      this.syncLogoToDOM();
      this.syncPsxToDOM();
      this.syncSeraphToDOM();
    });
  }

  animate() {

    const delta = this.clock.getDelta();
    const t = this.clock.elapsedTime; // updated by getDelta(), no second clock read!!

    this.psxMixer?.update(delta * 0.9);
    this.gallery.rotation.y = t * 0.05;

    this.badTVPass.uniforms.time.value = t * 0.05;
    this.asciiFxMaterial.uniforms.u_time.value = t;

    this.camera.layers.set(LAYER.LOGO);
    this.camera.layers.enable(LAYER.PSX);
    this.composer.render();

    this.camera.layers.set(LAYER.SERAPH);
    this.asciiFxComposer.render();

    this.camera.layers.set(LAYER.GALLERY);
    this.galleryComposer.render();

    this.mixPass.uniforms.fxTexture.value = this.composer.readBuffer.texture; // result of FX chain
    this.mixPass.uniforms.asciiFxColor.value = this.asciiFxComposer.readBuffer.texture;
    this.mixPass.uniforms.asciiFxDepth.value = this.asciiFxComposer.writeBuffer.depthTexture;
    this.mixPass.uniforms.galleryColor.value = this.galleryComposer.readBuffer.texture;
    this.mixPass.uniforms.galleryDepth.value = this.galleryComposer.readBuffer.depthTexture;

    this.finalComposer.render();
  }
}

new MainScreen({ dom: document.getElementById('webgl') });