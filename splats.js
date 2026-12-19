import * as T from "three";

// Local finite differences form the two tangent axes of each 3D ellipsoid.
// Do not stretch a Gaussian across foreground/background discontinuities.
export function tangentField({ width: w, height: h, positions: p }) {
  const x = new Float32Array(p.length),
    y = new Float32Array(p.length);
  function tangent(i, j, sign, buffer, axis) {
    const dx = p[j] - p[i],
      dy = p[j + 1] - p[i + 1],
      dz = p[j + 2] - p[i + 2];
    const spacing = (1 - p[i + 2]) / Math.max(w, h);
    if (dx * dx + dy * dy + dz * dz > spacing * spacing * 12) {
      buffer[i + axis] = spacing * 0.71;
    } else {
      buffer[i] = dx * sign * 0.74;
      buffer[i + 1] = dy * sign * 0.74;
      buffer[i + 2] = dz * sign * 0.74;
    }
  }
  for (let i = 0; i < w * h; i++) {
    const u = (i + 1) % w ? 1 : -1,
      v = i < w * (h - 1) ? 1 : -1;
    tangent(i * 3, (i + u) * 3, u, x, 0);
    tangent(i * 3, (i + v * w) * 3, v, y, 1);
  }
  // Compact occluded background samples lack regular neighbors.
  for (let j = 3 * w * h; j < p.length; j += 3) {
    x[j] = y[j + 1] = (0.76 * (1 - p[j + 2])) / Math.max(w, h);
  }
  return [x, y];
}

// Project the full covariance via the derivative of homogeneous division.
// Point sprites only bound the support; opacity uses the inverse 2D covariance.
const vertexShader = `
uniform vec2 viewportPx;
attribute vec3 tint;
attribute vec3 tangentA;
attribute vec3 tangentB;
varying vec3 rgb;
varying vec3 conic;
varying float diameter;
vec2 jacobian(vec4 p,vec3 v){
 vec4 delta=projectionMatrix*modelViewMatrix*vec4(v,0.);
 return .5*viewportPx*(delta.xy*p.w-p.xy*delta.w)/(p.w*p.w);
}
void main(){
 vec4 clip=projectionMatrix*modelViewMatrix*vec4(position,1.);
 gl_Position=clip;
 vec3 n=cross(tangentA,tangentB);
 vec2 u=jacobian(clip,tangentA);
 vec2 v=jacobian(clip,tangentB);
 vec2 w=jacobian(clip,n*0.26/sqrt(max(length(n),1.e-12)));
 vec3 a=vec3(u.x,v.x,w.x),b=vec3(u.y,v.y,w.y);
 float xx=dot(a,a)+.22,yy=dot(b,b)+.22,xy=dot(a,b);
 conic=vec3(yy,-2.*xy,xx)/max(xx*yy-xy*xy,1.e-8);
 diameter=ceil(clamp(6.*sqrt(max(xx,yy)),2.,64.));
 gl_PointSize=diameter;
 rgb=tint;
}`;
const fragmentShader = `
varying vec3 rgb;
varying vec3 conic;
varying float diameter;
void main(){
 vec2 d=(gl_PointCoord-.5)*vec2(1.,-1.)*diameter;
 float q=dot(conic,vec3(d.x*d.x,d.x*d.y,d.y*d.y));
 if(q>9.)discard;
 gl_FragColor=vec4(rgb,0.93*exp(-.5*q));
}`;

export function splats(data) {
  const [u, v] = tangentField(data);
  const geometry = new T.BufferGeometry();
  const p = data.positions,
    count = p.length / 3;
  const indices = new Uint32Array(count),
    depth = new Float32Array(count);
  for (let i = 0; i < count; i++) indices[i] = i;
  geometry.setIndex(new T.BufferAttribute(indices, 1));
  geometry.setAttribute("position", new T.BufferAttribute(p, 3));
  geometry.setAttribute("tint", new T.BufferAttribute(data.colors, 3, true));
  geometry.setAttribute("tangentA", new T.BufferAttribute(u, 3));
  geometry.setAttribute("tangentB", new T.BufferAttribute(v, 3));
  const viewportPx = new T.Vector2();
  const material = new T.ShaderMaterial({
    uniforms: { viewportPx: { value: viewportPx } },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
  });
  const object = new T.Points(geometry, material);
  // View-space z is negative. Composite far to near when the orbit changes.
  object.sortView = (camera, renderer) => {
    camera.updateMatrixWorld();
    const m = camera.matrixWorldInverse.elements;
    renderer.getDrawingBufferSize(viewportPx);
    for (let i = 0; i < count; i++)
      depth[i] = m[2] * p[i * 3] + m[6] * p[i * 3 + 1] + m[10] * p[i * 3 + 2];
    indices.sort((a, b) => depth[a] - depth[b]);
    geometry.index.needsUpdate = true;
  };
  return object;
}
