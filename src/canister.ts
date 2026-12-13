import {
  BoxGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  TorusGeometry,
} from "three";
import { artwork, printLabel } from "./textures";

export function cartridge() {
  const body = new Group();
  const black = new MeshStandardMaterial({
    color: 0x202021,
    metalness: 0.29,
    roughness: 0.36,
  });
  const rim = new MeshStandardMaterial({
    color: 0x313131,
    roughness: 0.25,
    metalness: 0.56,
  });
  const spool = new MeshStandardMaterial({ color: 0x131314, roughness: 0.45 });
  const label = new MeshStandardMaterial({
    map: printLabel(),
    roughness: 0.47,
  });
  function tube(
    r: number,
    h: number,
    y: number,
    material = black,
    open = false,
  ) {
    const mesh = new Mesh(
      new CylinderGeometry(r, r, h, 128, 1, open, -Math.PI),
      material,
    );
    mesh.position.y = y;
    body.add(mesh);
  }
  function lip(r: number, y: number, size: number) {
    const m = new Mesh(new TorusGeometry(r, size, 12, 100), rim);
    m.rotation.x = Math.PI / 2;
    m.position.y = y;
    body.add(m);
  }
  tube(1, 2.88, 0, label, true);
  for (const dir of [-1, 1]) {
    tube(1.043, 0.156, dir * 1.49);
    lip(1.015, dir * 1.554, 0.034);
    lip(1.028, dir * 1.418, 0.018);
    tube(0.89, 0.038, dir * 1.575, rim);
    tube(0.81, 0.048, dir * 1.59);
    lip(0.465, dir * 1.618, 0.032);
  }
  tube(0.365, 0.41, 1.81, spool, true);
  spool.side = DoubleSide;
  lip(0.345, 2.006, 0.025);
  tube(0.317, 0.026, 1.808, spool);
  const key = new Mesh(new BoxGeometry(0.085, 0.17, 0.62), black);
  key.position.y = 1.89;
  body.add(key);
  for (let i = 0; i < 48; i++) {
    const a = (i * Math.PI) / 24;
    const ridge = new Mesh(new BoxGeometry(0.014, 0.33, 0.013), black);
    ridge.position.set(0.366 * Math.sin(a), 1.81, 0.366 * Math.cos(a));
    body.add(ridge);
  }
  const slot = new Mesh(new BoxGeometry(0.27, 2.94, 0.28), black);
  slot.position.set(0.994, 0, -0.12);
  body.add(slot);
  const seal = new Mesh(new BoxGeometry(0.04, 2.9, 0.26), rim);
  seal.position.set(1.14, 0, -0.12);
  body.add(seal);
  const leader = artwork(
    1400,
    1300,
    (c) => {
      c.fillStyle = "#6a3821";
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(415, 0);
      c.bezierCurveTo(645, 0, 492, 472, 721, 472);
      c.lineTo(1294, 472);
      c.quadraticCurveTo(1400, 472, 1400, 572);
      c.lineTo(1400, 1200);
      c.quadraticCurveTo(1400, 1300, 1290, 1300);
      c.lineTo(0, 1300);
      c.fill();
      c.clip();
      c.fillStyle = "#432117";
      c.fillRect(0, 148, 1400, 1004);
      c.fillStyle = "#b87336";
      c.font = "bold 34px monospace";
      c.fillText("IF 400    ▶   0", 112, 1138);
      for (let i = 0; i < 8; i++)
        for (const y of [42, 1180]) {
          c.globalCompositeOperation = "destination-out";
          c.beginPath();
          c.roundRect(i * 176 + 34, y, 107, 79, 14);
          c.fill();
        }
    },
    true,
  );
  const geo = new PlaneGeometry(3, 2.62, 64, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = geo.attributes.uv.getX(i);
    pos.setXYZ(
      i,
      1 + 2.88 * u,
      pos.getY(i) - u * 0.38,
      0.44 * Math.sin(u * 5.2) - 0.14,
    );
  }
  geo.computeVertexNormals();
  const strip = new Mesh(
    geo,
    new MeshStandardMaterial({
      map: leader,
      alphaTest: 0.5,
      roughness: 0.32,
      side: DoubleSide,
    }),
  );
  body.add(strip);
  return body;
}
