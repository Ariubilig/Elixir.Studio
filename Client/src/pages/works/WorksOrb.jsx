import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { loadImage } from "../../lib/preload";
import "./WorksOrb.css";

const config = {
  // About this many tiles; the real count is rounded to a whole number of
  // rounds through the works, so every cover appears equally often.
  targetItemCount: 30,
  aspectRatio: 7 / 5,
  orbRadius: 6.5,
  minItemSize: 1,
  maxItemSize: 1.5,
  depthScaleBack: 0.5,
  depthScaleFront: 1.75,
  cameraDistance: 15,
  dragSensitivity: 0.0035,
  wheelSensitivity: 0.0025,
  rotationEase: 0.075,
  momentumFriction: 0.95,
  parallaxStrength: 1.2,
  parallaxEase: 0.05,
  // A press that travels further than this is a drag, not a click.
  clickSlop: 6,
  // Below these the orb counts as at rest and frames stop being drawn.
  restAngle: 1e-5,
  restParallax: 1e-4,
  restMomentum: 0.01,
  // Portrait screens (phones): how much of the orb's radius the screen's
  // half-width shows. Below 1 the orb runs off both sides, the way it runs
  // off the top and bottom on desktop, so the tiles stay big enough to see.
  // Raise it to pull back and show more of the orb; wide screens keep
  // cameraDistance as it is.
  fitRatio: 0.55,
};

// Gentler motion for people who ask their OS for less: no cursor parallax,
// and the orb settles quickly instead of gliding.
const REDUCED_MOTION = {
  parallaxStrength: 0,
  rotationEase: 0.2,
  momentumFriction: 0.8,
};

/**
 * @param {{ works: { title: string, image: string }[] }} props
 * Tile i shows works[i % works.length], so every work appears several times.
 */
export default function WorksOrb({ works }) {
  const mountRef = useRef(null);
  // Last title stays put while the label fades out, so it never blanks first.
  const [label, setLabel] = useState({ title: "", shown: false });

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || works.length === 0) return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? { ...config, ...REDUCED_MOTION }
      : config;
    let disposed = false;
    // Set by anything that changes the picture while the orb itself is still.
    let needsRender = true;

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(
      45,
      window.innerWidth / window.innerHeight,
      0.1,
      100,
    );
    // How far back the camera sits for the current shape of the screen.
    const fitCamera = () => {
      const halfTan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const fitDistance =
        (config.orbRadius * config.fitRatio) / (halfTan * camera.aspect);
      camera.position.z = Math.max(config.cameraDistance, fitDistance);
    };
    fitCamera();

    // Transparent canvas, so the page's own --bg shows through. At 2x and up
    // the pixels are already fine enough, so MSAA there is cost for nothing.
    const pixelRatio = Math.min(window.devicePixelRatio, 2);
    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: pixelRatio < 2,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.appendChild(renderer.domElement);

    // One texture per distinct cover, built from the image the intro already
    // fetched and decoded (see lib/preload).
    const textures = new Map();
    const textureFor = (src, material) => {
      let entry = textures.get(src);
      if (!entry) {
        const texture = new THREE.Texture();
        texture.colorSpace = THREE.SRGBColorSpace;
        entry = { src, texture, materials: [] };
        textures.set(src, entry);
      }
      entry.materials.push(material);
      return entry.texture;
    };
    const prepareTexture = async ({ src, texture, materials }) => {
      const img = await loadImage(src);
      if (!img) {
        // A missing cover drops its tiles rather than drawing them black.
        materials.forEach((m) => (m.visible = false));
        return;
      }
      // Cover-crop into the tile's ratio.
      const imageAspect = img.naturalWidth / img.naturalHeight;
      if (imageAspect > config.aspectRatio) {
        texture.repeat.set(config.aspectRatio / imageAspect, 1);
      } else {
        texture.repeat.set(1, imageAspect / config.aspectRatio);
      }
      texture.offset.set(
        (1 - texture.repeat.x) / 2,
        (1 - texture.repeat.y) / 2,
      );
      texture.image = img;
      texture.needsUpdate = true;
    };

    const orb = new THREE.Group();
    scene.add(orb);

    // Fibonacci sphere: even spacing without visible rows.
    const itemGeometry = new THREE.PlaneGeometry(config.aspectRatio, 1);
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const materials = [];

    const itemCount =
      works.length *
      Math.max(1, Math.round(config.targetItemCount / works.length));

    for (let i = 0; i < itemCount; i++) {
      const work = works[i % works.length];
      const material = new THREE.MeshBasicMaterial();
      material.map = textureFor(work.image, material);
      materials.push(material);
      const item = new THREE.Mesh(itemGeometry, material);

      const height = 1 - (i / (itemCount - 1)) * 2;
      const ringRadius = Math.sqrt(1 - height * height);
      const angle = goldenAngle * i;

      item.position.set(
        Math.cos(angle) * ringRadius * config.orbRadius,
        height * config.orbRadius,
        Math.sin(angle) * ringRadius * config.orbRadius,
      );
      item.userData.baseSize = THREE.MathUtils.randFloat(
        config.minItemSize,
        config.maxItemSize,
      );
      item.userData.title = work.title;
      orb.add(item);
    }

    let isDragging = false;
    let lastPointerX = 0;
    let lastPointerY = 0;
    let downX = 0;
    let downY = 0;
    let pressMoved = false;
    let pointerOverOrb = false;
    // Latest pointer position and kind, for hover tests between moves.
    const pointer = { x: -1, y: -1, type: "mouse" };
    let hovered = null;
    // The clicked tile: its name stays up while the orb turns it to the
    // centre, until the mouse actually moves off (or a drag/wheel takes over).
    let pinned = null;
    let pinX = 0;
    let pinY = 0;
    const dragMovement = { x: 0, y: 0 };
    const momentum = { x: 0, y: 0 };
    const wheelMovement = { x: 0, y: 0 };
    const cursor = { x: 0, y: 0 };
    const parallax = { x: 0, y: 0 };

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    // Front-most tile under a screen point, or null.
    const pick = (clientX, clientY) => {
      pointerNdc.set(
        (clientX / window.innerWidth) * 2 - 1,
        -(clientY / window.innerHeight) * 2 + 1,
      );
      raycaster.setFromCamera(pointerNdc, camera);
      return raycaster.intersectObjects(orb.children, false)[0]?.object ?? null;
    };

    const setHovered = (item) => {
      if (item === hovered) return;
      hovered = item;
      mount.classList.toggle("is-hovering", !!item);
      setLabel((prev) =>
        item
          ? { title: item.userData.title, shown: true }
          : { ...prev, shown: false },
      );
    };

    const targetRotation = new THREE.Quaternion();
    const frameRotation = new THREE.Quaternion();
    const frameAngles = new THREE.Euler();
    const itemRotation = new THREE.Quaternion();
    const itemPosition = new THREE.Vector3();
    const focusFrom = new THREE.Vector3();
    const focusTo = new THREE.Vector3();
    const focusDelta = new THREE.Quaternion();

    // Turn the orb so this tile sits on the line from the centre to the
    // camera, i.e. dead centre on screen. The existing slerp toward
    // targetRotation does the easing, so a click glides like a drag settles.
    const focusItem = (item) => {
      focusFrom.copy(item.position).normalize().applyQuaternion(targetRotation);
      focusTo.copy(camera.position).normalize();
      focusDelta.setFromUnitVectors(focusFrom, focusTo);
      targetRotation.premultiply(focusDelta);
      momentum.x = 0;
      momentum.y = 0;
      needsRender = true;
    };

    const trackPointer = (event) => {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.type = event.pointerType;
    };

    const onPointerDown = (event) => {
      if (event.button !== 0) return; // right/middle click don't grab
      trackPointer(event);
      isDragging = true;
      pressMoved = false;
      downX = lastPointerX = event.clientX;
      downY = lastPointerY = event.clientY;
      momentum.x = 0;
      momentum.y = 0;
    };
    const onPointerMove = (event) => {
      trackPointer(event);
      needsRender = true; // hover has to be re-tested even if nothing moves
      cursor.x = (event.clientX / window.innerWidth) * 2 - 1;
      cursor.y = (event.clientY / window.innerHeight) * 2 - 1;
      // Over the nav (or anything else on top) the orb isn't what's hovered.
      pointerOverOrb = mount.contains(event.target);
      if (
        pinned &&
        Math.hypot(event.clientX - pinX, event.clientY - pinY) >
          config.clickSlop
      ) {
        pinned = null;
      }

      if (!isDragging) return;
      if (
        !pressMoved &&
        Math.hypot(event.clientX - downX, event.clientY - downY) >
          config.clickSlop
      ) {
        pressMoved = true;
      }
      dragMovement.x += event.clientX - lastPointerX;
      dragMovement.y += event.clientY - lastPointerY;
      lastPointerX = event.clientX;
      lastPointerY = event.clientY;
    };
    const onPointerUp = (event) => {
      if (!isDragging) return;
      isDragging = false;
      needsRender = true;
      if (pressMoved) return;
      const item = pick(event.clientX, event.clientY);
      if (!item) return;
      focusItem(item);
      // Also how a tap shows the name on touch, which has no hover at all.
      pinned = item;
      pinX = event.clientX;
      pinY = event.clientY;
      setHovered(item);
    };
    const onPointerCancel = () => {
      isDragging = false;
    };
    const onPointerLeave = () => {
      pointerOverOrb = false;
      needsRender = true;
    };
    const onWheel = (event) => {
      event.preventDefault();
      wheelMovement.x -= event.deltaX;
      wheelMovement.y -= event.deltaY;
      pinned = null; // the wheel spins it away, so the name goes with it
      needsRender = true;
    };
    // Applied on the next frame, so a drag-resize costs one resize per frame
    // rather than one per event.
    let sizeDirty = false;
    const onResize = () => {
      sizeDirty = true;
      needsRender = true;
    };

    mount.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    document.documentElement.addEventListener("pointerleave", onPointerLeave);
    mount.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("resize", onResize);

    let frameId = 0;
    let lastTime = performance.now();
    // The ease and friction values are tuned per 60fps frame. Scaling them by
    // real elapsed time keeps a glide or a click-to-centre the same length on
    // a 120/144Hz screen as on a 60Hz one, instead of twice as quick.
    let frames = 1;
    const ease = (amount) => 1 - Math.pow(1 - amount, frames);

    function animate(now = performance.now()) {
      frameId = requestAnimationFrame(animate);
      // Capped, so the first frame after a tab switch doesn't jump.
      frames = Math.min((now - lastTime) / (1000 / 60), 4);
      lastTime = now;

      // At rest — not held, no glide left, no wheel, eased all the way in —
      // there is nothing new to draw, so skip the whole frame.
      const atRest =
        !needsRender &&
        !isDragging &&
        Math.abs(momentum.x) < motion.restMomentum &&
        Math.abs(momentum.y) < motion.restMomentum &&
        orb.quaternion.angleTo(targetRotation) < motion.restAngle &&
        Math.abs(parallax.x - cursor.x) < motion.restParallax &&
        Math.abs(parallax.y - cursor.y) < motion.restParallax;
      if (atRest) return;
      needsRender = false;

      if (sizeDirty) {
        sizeDirty = false;
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        fitCamera();
        // Also catches the window moving to a screen of another density.
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setSize(window.innerWidth, window.innerHeight);
      }

      if (isDragging) {
        momentum.x = THREE.MathUtils.lerp(momentum.x, dragMovement.x, 0.5);
        momentum.y = THREE.MathUtils.lerp(momentum.y, dragMovement.y, 0.5);
      } else {
        const friction = Math.pow(motion.momentumFriction, frames);
        momentum.x *= friction;
        momentum.y *= friction;
      }

      const moveX = isDragging ? dragMovement.x : momentum.x;
      const moveY = isDragging ? dragMovement.y : momentum.y;

      const rotateX =
        moveY * config.dragSensitivity +
        wheelMovement.y * config.wheelSensitivity;
      const rotateY =
        moveX * config.dragSensitivity +
        wheelMovement.x * config.wheelSensitivity;

      frameAngles.set(rotateX, rotateY, 0);
      frameRotation.setFromEuler(frameAngles);
      targetRotation.premultiply(frameRotation);
      orb.quaternion.slerp(targetRotation, ease(motion.rotationEase));

      dragMovement.x = 0;
      dragMovement.y = 0;
      wheelMovement.x = 0;
      wheelMovement.y = 0;

      const parallaxStep = ease(motion.parallaxEase);
      parallax.x = THREE.MathUtils.lerp(parallax.x, cursor.x, parallaxStep);
      parallax.y = THREE.MathUtils.lerp(parallax.y, cursor.y, parallaxStep);
      camera.position.x = parallax.x * motion.parallaxStrength;
      camera.position.y = -parallax.y * motion.parallaxStrength;
      camera.lookAt(0, 0, 0);

      // Every tile faces the camera, and grows as it swings to the front.
      itemRotation.copy(orb.quaternion).invert().multiply(camera.quaternion);
      orb.children.forEach((item) => {
        item.quaternion.copy(itemRotation);
        itemPosition.copy(item.position).applyQuaternion(orb.quaternion);
        const depth = (itemPosition.z / config.orbRadius + 1) / 2;
        const size =
          item.userData.baseSize *
          THREE.MathUtils.lerp(
            config.depthScaleBack,
            config.depthScaleFront,
            depth,
          );
        item.scale.set(size, size, 1);
      });
      orb.updateMatrixWorld();

      // Re-test every frame: tiles slide under a still cursor as the orb
      // turns. A drag clears the name; touch only sets it by tapping; a
      // pinned (just clicked) tile holds it until the mouse moves on.
      if (isDragging && pressMoved) {
        pinned = null;
        setHovered(null);
      } else if (!isDragging && !pinned && pointer.type === "mouse") {
        setHovered(pointerOverOrb ? pick(pointer.x, pointer.y) : null);
      }

      renderer.render(scene, camera);
    }

    // Start once every cover is ready: textures uploaded and the shader
    // compiled up front, so neither lands as a hitch mid-motion. Preloaded
    // during the intro, this normally resolves straight away.
    Promise.all([...textures.values()].map(prepareTexture)).then(() => {
      if (disposed) return;
      textures.forEach(({ texture }) => {
        if (texture.image) renderer.initTexture(texture);
      });
      renderer.compile(scene, camera);
      animate();
    });

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      mount.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      document.documentElement.removeEventListener(
        "pointerleave",
        onPointerLeave,
      );
      mount.removeEventListener("wheel", onWheel);
      window.removeEventListener("resize", onResize);
      itemGeometry.dispose();
      materials.forEach((m) => m.dispose());
      textures.forEach(({ texture }) => texture.dispose());
      renderer.dispose();
      // Frees the GL context now rather than at GC: every open of Works makes
      // a fresh one, and browsers start dropping old ones past ~16.
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [works]);

  return (
    <>
      <div ref={mountRef} className="works-orb" />
      <div
        className={`works-orb__label${label.shown ? " is-shown" : ""}`}
        aria-hidden="true"
      >
        <span key={label.title}>{label.title}</span>
      </div>
    </>
  );
}
