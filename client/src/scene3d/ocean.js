import * as T from 'three';

const atmosphere = `
  varying vec3 world;
  uniform vec3 sun;
  float hash(vec2 p) {
    vec3 h = fract(p.xyx * vec3(.1031, .1030, .0973));
    h += dot(h, h.yzx + 33.33);
    return fract((h.x + h.y) * h.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.0-2.0*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
               mix(hash(i+vec2(0,1)),hash(i+1.0),f.x),f.y);
  }
  vec3 sky(vec3 d) {
    float h = max(d.y, 0.0);
    float a = max(0.0,dot(sun,d));
    vec3 horizon = mix(vec3(.32,.49,.64),vec3(1.,.36,.16),pow(a,5.));
    vec3 c = mix(vec3(.006,.016,.059),vec3(.075,.16,.31),exp(-h*4.));
    c = mix(c,horizon,exp(-h*12.));
    return c + vec3(1.,.54,.22)*(pow(a,70.)*.6 + pow(a,800.)*.7);
  }
`;

export function createOcean(scene) {
  const sun = new T.Vector3(-.53, .085, .85).normalize();
  scene.fog = new T.FogExp2(0x87b5d2, .00083);
  const key = new T.DirectionalLight(0xffc08c, 2.6);
  key.position.copy(sun).setY(.52);
  const fill = new T.DirectionalLight(0xabdcff, 1.65);
  fill.position.set(4, 7, -5);
  scene.add(key, fill, new T.HemisphereLight(0xc4e3ff, 0x425475, 1.38));

  const uniforms = { sun: { value: sun }, clock: { value: 0 }, swell: { value: .5 } };
  const sky = new T.Mesh(new T.SphereGeometry(2600, 48, 24), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, uniforms,
    vertexShader: `
      varying vec3 world;
      void main(){
        world = position;
        gl_Position = projectionMatrix * viewMatrix * vec4(position+cameraPosition,1.);
      }`,
    fragmentShader: atmosphere + `
      void main(){
        vec3 d = normalize(world);
        vec3 c = sky(d);
        vec2 uv = d.xz / max(.025,d.y) * vec2(.7,1.9);
        float clouds = noise(uv)*.55 + noise(uv*2.4)*.3 + noise(uv*6.)*.15;
        c = mix(c,vec3(.15,.17,.29),smoothstep(.47,.8,clouds)*smoothstep(.01,.16,d.y)*.6);
        c += vec3(2.,1.35,.6)*(1.-smoothstep(.022,.024,distance(d,sun)));
        float ridge = noise(d.xz*13.)*.024+noise(d.xz*51.)*.008;
        c = mix(c,vec3(.14,.23,.32),1.-smoothstep(ridge,ridge+.002,d.y));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  }));
  sky.frustumCulled = false;
  sky.renderOrder = -2;
  // Merkezde sık, ufka doğru seyrek ızgara.
  const plane = new T.PlaneGeometry(2, 2, 240, 240).rotateX(-Math.PI / 2);
  const sea = new T.Mesh(plane, new T.ShaderMaterial({
    uniforms, side: T.DoubleSide,
    vertexShader: `
      uniform float clock, swell;
      varying vec3 world;
      varying vec2 slope;
      void wave(vec2 dir,float freq,float speed,float height) {
        float phase = dot(world.xz,dir)*freq + clock*speed;
        world.y += height*sin(phase);
        slope += dir*freq*height*cos(phase);
      }
      void main(){
        vec2 p = position.xz;
        p *= 50.+1950.*pow(abs(p),vec2(5.));
        world=vec3(p.x,0.,p.y);
        slope=vec2(0.);
        wave(vec2(.84,.54),.56,1.8,.46);
        wave(vec2(-.45,.89),.92,2.3,.21);
        wave(vec2(.21,.98),1.8,3.,.07);
        world.y *= swell;
        slope *= swell;
        gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader: atmosphere + `
      uniform float clock, swell;
      varying vec2 slope;
      void main(){
        vec3 view = normalize(cameraPosition-world);
        float dist = distance(cameraPosition,world);
        vec2 uv=world.xz*vec2(1.3,3.);
        vec2 ripples = (vec2(noise(uv+clock),noise(uv*1.7-clock))-.5)
          * (1.-smoothstep(28.,135.,dist));
        vec2 grad = slope + ripples*(.08+.25*swell);
        vec3 n = normalize(vec3(-grad.x,1.,-grad.y));
        vec3 reflected = reflect(-view,n);
        float fresnel = pow(1.-clamp(dot(n,view),0.,1.),4.);
        vec3 c = mix(vec3(.003,.032,.066),vec3(.014,.125,.16),smoothstep(-.5,.6,world.y));
        c = mix(c, sky(reflected), .08+.59*fresnel);
        c += vec3(1.,.49,.18)*pow(max(0.,dot(reflected,sun)),380.)*2.;
        float edge = length(vec2(world.x/5.3,(world.z-1.)/23.));
        c *= .48+.52*smoothstep(.92,1.23,edge);
        float foam = (1.-smoothstep(.02,.17,abs(edge-1.)))*swell;
        c += vec3(.38,.7,.83)*smoothstep(.45,.85,foam + world.y*.32 + ripples.y);
        gl_FragColor=vec4(mix(c,vec3(.14,.23,.32),smoothstep(80.,750.,dist)),1.);
        #include <colorspace_fragment>
      }`,
  }));
  sea.frustumCulled = false;
  scene.add(sky, sea);
  return (time, seaState) => {
    uniforms.clock.value = time;
    uniforms.swell.value = seaState;
  };
}
