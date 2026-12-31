// Abre um furo redondo em volta do personagem, só no que fica entre ele e a câmera. O resto da parede continua inteiro.
import * as T from 'three';
// centro: o personagem visto pela câmera. raio: largura e altura do furo, em metros. cima e frente: direções do mundo vistas pela câmera.
export const FURO = { centro: { value: new T.Vector3() }, raio: { value: new T.Vector2(1.7, 1.7) }, cima: { value: new T.Vector3(0, 1, 0) }, frente: { value: new T.Vector3(0, 0, 1) } };
const DECLARA = 'varying vec3 vFuro;\n', furados = new Map();
// Uma face tapa o personagem quando ele está atrás dela. As faces deitadas, como o topo da parede, só quando estão mais altas e à frente.
const TESTA = `{ vec3 d = vFuro - furoCentro; vec2 e = d.xy / furoRaio; if (dot(e, e) < 1.) { vec3 n = normalize(cross(dFdx(vFuro), dFdy(vFuro))); if (n.z < 0.) n = -n;
  if (abs(dot(n, furoCima)) > .6 ? dot(d, furoCima) > .1 && dot(d, furoFrente) > .1 : dot(n, d) > .05) discard; } }
`;
export function comFuro(m) {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { furoCentro: FURO.centro, furoRaio: FURO.raio, furoCima: FURO.cima, furoFrente: FURO.frente });
    s.vertexShader = DECLARA + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvFuro = mvPosition.xyz;');
    s.fragmentShader = DECLARA + 'uniform vec3 furoCentro, furoCima, furoFrente; uniform vec2 furoRaio;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + TESTA);
  }; m.customProgramCacheKey = () => 'furo'; return m;
}
// Cópia furada de um material, uma para cada
export function furado(m) { let f = furados.get(m); if (!f) { f = comFuro(m.clone()); f.name = m.name; furados.set(m, f); } return f; }
const eixo = new T.Vector3();
export function miraFuro(cam, x, y, z, raio, az) {
  FURO.centro.value.set(x, y, z).applyMatrix4(cam.matrixWorldInverse); FURO.raio.value.set(raio, raio);
  FURO.cima.value.copy(eixo.set(0, 1, 0).transformDirection(cam.matrixWorldInverse)); FURO.frente.value.copy(eixo.set(Math.sin(az), 0, Math.cos(az)).transformDirection(cam.matrixWorldInverse));
}
