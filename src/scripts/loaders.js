import * as THREE from 'three';
import { DRACOLoader, GLTFLoader } from 'three/examples/jsm/Addons.js';

const textureLoader = new THREE.TextureLoader();
const gltfLoader = new GLTFLoader();
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('/jsm/');
dracoLoader.setDecoderConfig({ type: 'js' });
gltfLoader.setDRACOLoader(dracoLoader); // only used when a .glb is Draco-compressed

// TODO: Change to THREE.LoadingManager
const logProgress = (name) => (xhr) => console.log(`${(xhr.loaded / xhr.total) * 100}% loaded [${name}]`);

export const loadTexture = (url) => textureLoader.loadAsync(url);
export const loadGLB = (url, name) => gltfLoader.loadAsync(url, logProgress(name));