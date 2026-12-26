export const vertex = `
varying vec2 v;
void main(){
 v=uv;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;

/** Averages the photo and keeps highlights in alpha. */
export const gather = `
varying vec2 v;
uniform sampler2D photo;
uniform vec2 texel;
void main(){
 vec4 sum=vec4(0.);
 for(int i=0;i<4;i++)for(int j=0;j<4;j++){
   vec2 o=(vec2(float(i),float(j))-1.5)*.25*texel;
   vec3 c=pow(texture2D(photo,vec2(v.x,1.-v.y)+o).rgb,vec3(2.2));
   float m=dot(c,vec3(.35,.5,.15));
   sum+=vec4(c,smoothstep(.55,.98,m));
 }
 gl_FragColor=sqrt(sum/16.);
}`;
/** One direction of a Gaussian blur. Values are stored as square roots. */
export const blur = `
varying vec2 v;
uniform sampler2D photo;
uniform vec2 texel;
void main(){
 vec4 sum=vec4(0.);
 float total=0.;
 for(int i=-6;i<=6;i++){
   float w=exp(-float(i*i)*.075);
   vec4 c=texture2D(photo,v+float(i)*texel);
   sum+=c*c*w;
   total+=w;
 }
 gl_FragColor=sqrt(sum/total);
}`;

// The photo is treated as a scene and photographed again on film. Everything
// happens in the order it does in a camera and a lab: lens and light spread,
// exposure of the three dye layers, grain in the density of the negative, and
// the print. Only the very last step is display-referred.
export const film = `
varying vec2 v;
uniform sampler2D photo, border, near, far;
uniform vec2 ratio, offset, span, cropStart, cropSize, res;
uniform mat3 mixer;
uniform vec3 curve, lift, gain, shade, light, haloColor, monoMix;
uniform float exposure,sat,satHigh,greens,skin,blues,leaves,warmth,halo,bloom,soft,scene,grain,grainDensity,chroma,mono;
uniform float vignette,leak,side,burn,spot,salt,strength,jitter,damage,scratch;

vec3 samplePhoto(vec2 p){return texture2D(photo,(vec2(p.x,1.-p.y)-cropStart)/cropSize).rgb;}
vec3 hash(vec2 p){
 vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
 q+=dot(q,q.yxz+33.33);
 return fract((q.xxy+q.yxx)*q.zyx);
}
vec3 noise(vec2 p){
 vec2 a=floor(p),f=fract(p);
 f=f*f*(3.-2.*f);
 return mix(mix(hash(a),hash(a+vec2(1,0)),f.x),mix(hash(a+vec2(0,1)),hash(a+1.),f.x),f.y)-.5;
}
float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
vec3 toLinear(vec3 c){return pow(max(c,0.),vec3(2.2));}
vec3 rgb2hsv(vec3 c){
 vec4 K=vec4(0.,-1./3.,2./3.,-1.);
 vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g));
 vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r));
 float d=q.x-min(q.w,q.y);
 return vec3(abs(q.z+(q.w-q.y)/(6.*d+1e-10)),d/(q.x+1e-10),q.x);
}
vec3 hsv2rgb(vec3 c){
 vec3 p=abs(fract(c.xxx+vec3(1.,2./3.,1./3.))*6.-3.);
 return c.z*mix(vec3(1.),clamp(p-1.,0.,1.),c.y);
}
float window(float h,float centre,float width){
 float d=abs(fract(h-centre+.5)-.5);
 return 1.-smoothstep(width*.5,width,d);
}
// Film layers and print paper together: a soft toe, a straight middle and a
// long shoulder. Input in stops around mid grey, output on paper.
vec3 paper(vec3 stops){
 vec3 x=stops*mix(vec3(.82),vec3(1.),smoothstep(-3.,.5,stops));
 return 1./(1.+exp(.55-.75*x));
}
void main(){
 vec2 uv=offset+v*span;
 float moving=step(.0001,jitter);
 // Gate weave: the frame never sits still in a cine camera.
 uv+=moving*(hash(vec2(jitter,7.3)).xy-.5)*.0016;
 vec2 p=uv-.5;
 float radius=dot(p,p)*2.;
 vec3 raw=samplePhoto(uv);

 // Grain clumps, in film coordinates. Three turned layers hide the lattice.
 vec2 q=uv*ratio*grainDensity+salt*13.+moving*hash(vec2(jitter,salt)).xy*400.;
 float cellPx=min(res.x,res.y)/grainDensity;
 vec3 n=noise(q)
   +.9*noise(mat2(.8,.6,-.6,.8)*q*.53+41.)
   +.5*noise(mat2(.6,-.8,.8,.6)*q*1.9+17.);
 n*=2.7;

 // Lens and emulsion. A phone sharpens every edge; film cannot. Detail is
 // spread over a small disc, wider in the corners, and broken up by the grain.
 float disc=soft*(1.+2.2*radius*radius);
 vec2 wobble=n.xy*min(disc,.0014)*.24/ratio;
 vec2 fringe=p*.0035*radius;
 vec3 src=samplePhoto(uv+wobble)*1.4;
 for(int i=0;i<8;i++){
   float a=float(i)*2.39996;
   vec2 o=vec2(cos(a),sin(a))*disc*sqrt((float(i)+.6)/8.)/ratio+wobble;
   vec3 s=samplePhoto(uv+o);
   s.r=samplePhoto(uv+o+fringe).r;
   s.b=samplePhoto(uv+o-fringe).b;
   src+=s;
 }
 vec3 lin=toLinear(src/9.4);
 vec4 close=texture2D(near,uv),wide=texture2D(far,uv);
 close*=close;wide*=wide;

 // Phones lift shadows and hold back skies until the light has no direction.
 // This gives the light its direction back.
 lin*=pow(clamp((lum(wide.rgb)+.02)/.2,.2,3.),scene);
 // Mist: bright areas breathe into their surroundings.
 lin=mix(lin,close.rgb*.55+wide.rgb*.45,bloom);
 lin*=1.+.07*noise(uv*ratio*2.2+salt).r;
 lin*=1.-vignette*smoothstep(.05,1.1,radius);
 lin*=1.+moving*.07*(hash(vec2(jitter,salt)).x-.5);
 // Halation: light passes the emulsion, bounces off the base and comes back
 // red. It exposes the film, so lamps stay white with a burning rim.
 lin+=haloColor*halo*(close.a*.8+wide.a*.55)*(1.-.7*smoothstep(.4,1.,lum(lin)));

 // Light that got into the camera.
 vec2 edge=side<.5?uv:side<1.5?1.-uv:side<2.5?uv.yx:1.-uv.yx;
 float d=edge.x+.05*noise(vec2(edge.y*3.,salt)).r+.03*sin(5.*edge.y+salt);
 float flare=leak*exp(-max(0.,d)*7.-6.*pow(abs(edge.y-spot),2.));
 float flame=burn*(1.-smoothstep(-.03,.22,d+.03*sin(edge.y*4.+spot*8.)));
 lin+=vec3(1.5,.3,.04)*flare+vec3(2.6,.75,.14)*flame+vec3(3.,2.2,1.)*flame*flame;

 // Exposure of the three layers.
 lin=max(mixer*(lin*light*exp2(exposure)),0.);
 if(mono>.5)lin=vec3(dot(lin,monoMix));
 // The layers overlap a little, so no colour is ever fully missing from one.
 float grey=dot(lin,vec3(.34,.5,.16));
 lin=mix(lin,vec3(grey),.045);
 vec3 stops=log2(max(lin,vec3(.0009))/.18);
 float m=log2(max(grey,.0009)/.18);
 // Dyes subtract light: a stronger colour is a denser, darker one. Turning up
 // saturation on a screen does the opposite, and that is what looks digital.
 vec3 dye=stops-m;
 float keep=sat*mix(1.,satHigh,smoothstep(.3,2.4,m))*mix(.72,1.,smoothstep(-5.,-1.5,m));
 dye=dye*keep/(1.+.16*abs(dye));
 float amount=dot(abs(dye),vec3(.34));
 stops=(m-.07*amount*sat)+dye;
 stops*=curve;
 // Grain lives in the density of the negative, so it is strongest in the mids
 // and disappears in paper white and deep black by itself.
 vec3 grains=mix(vec3(n.g),n,chroma);
 stops+=grain*grains*clamp(cellPx*1.1,.3,1.)*mix(1.,.55,smoothstep(.6,2.4,m));

 // The lab sets the balance on the scanner, on top of the finished negative.
 if(mono<.5)stops+=vec3(.42,.04,-.46)*warmth;

 vec3 white=paper(vec3(2.47)*curve);
 vec3 dev=clamp(paper(stops)/white*.965,0.,1.);
 vec3 c=lift+(gain-lift)*dev;
 float y=lum(c);
 c+=shade*smoothstep(0.,.22,y)*(1.-smoothstep(.2,.68,y));
 if(mono<.5){
   vec3 hsv=rgb2hsv(clamp(c,0.,1.));
   hsv.x=fract(hsv.x+greens*.035*window(hsv.x,.28,.14));
   hsv.y=clamp(hsv.y*mix(1.,skin,window(hsv.x,.07,.07))*mix(1.,blues,window(hsv.x,.58,.12))*mix(1.,leaves,window(hsv.x,.29,.13)),0.,1.);
   c=hsv2rgb(hsv);
 }

 // Scratches from the pressure plate, only on rolls that have them.
 for(int i=0;i<2;i++){
   vec3 r=hash(vec2(salt*.71+float(i)*13.1,floor(jitter*.13)+float(i)));
   if(r.z>scratch)continue;
   float x=r.x+.002*sin(uv.y*5.+r.y*20.)+moving*.0015*(hash(vec2(jitter,2.)).x-.5);
   float line=1.-smoothstep(.0002,.0012,abs(uv.x-x));
   line*=.5+noise(vec2(uv.y*40.,r.x*90.)).r;
   c=mix(c,vec3(.95,.92,.8),clamp(line*.45*damage,0.,1.));
 }
 vec4 frame=texture2D(border,uv);
 c=mix(clamp(c,0.,1.),frame.rgb,clamp(frame.a*damage,0.,1.));
 gl_FragColor=vec4(mix(raw,c,strength),1.);
}`;

export const surface = `
varying vec2 v;
uniform sampler2D photo, current, previous, paperMap;
uniform vec4 inset;
uniform float strength,blend,blur,shine,flash,density,strip,drift,gate,travel,time,alive;
float rnd(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){
 if(gate>.5&&abs(v.x+travel-.5)>.5)discard;
 float tick=floor(time*24.);
 // Gate weave: the frame drifts a hair, like film in a projector.
 vec2 weave=alive*vec2(sin(time*1.9)+.4*sin(time*5.3),sin(time*2.7)+.3*sin(time*7.1))*.0011;
 vec2 uv=(v-inset.xy)/inset.zw+weave;
 vec3 c;
 if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)))){
   c=texture2D(paperMap,v).rgb;
 }else{
 vec3 printColor=texture2D(current,uv).rgb;
 if(blend<1.)printColor=mix(texture2D(previous,uv).rgb,printColor,blend);
 c=mix(texture2D(photo,vec2(uv.x,1.-uv.y)).rgb,printColor,strength);
 float life=alive*strength;
 if(life>0.){
   // Living grain, flicker, dust and a running scratch on top of the print.
   float y=dot(c,vec3(.27,.65,.08));
   float g=rnd(floor(uv*vec2(900.,600.))+tick*.731)-.5;
   c+=life*.05*g*(.4+2.4*y*(1.-y));
   c*=1.+life*.035*(rnd(vec2(tick,3.1))-.5);
   float speck=step(.99965,rnd(floor(uv*vec2(260.,180.))+tick*1.37));
   c=mix(c,rnd(vec2(tick,uv.x))>.5?vec3(.05):vec3(.96,.94,.9),speck*life*.8);
   float on=step(.55,rnd(vec2(floor(time*1.5),9.)));
   float sx=rnd(vec2(floor(time*1.5),2.))+.004*sin(time*31.);
   c=mix(c,vec3(.9,.88,.82),on*life*.3*(1.-smoothstep(0.,.0012,abs(uv.x-sx))));
 }
 if(blur>.0001){
   for(int i=1;i<=4;i++){
    vec2 d=vec2(float(i)*blur,0.);
    c+=mix(texture2D(photo,vec2(uv.x,1.-uv.y)+d).rgb,texture2D(current,uv+d).rgb,strength);
    c+=mix(texture2D(photo,vec2(uv.x,1.-uv.y)-d).rgb,texture2D(current,uv-d).rgb,strength);
   }
   c/=9.;
 }
 }
 if(strip>0. && abs(v.y-.5)>.435){
   vec2 q=vec2(abs(fract(v.x*10.)-.5),abs(abs(v.y-.5)-.467));
   float hole=1.-smoothstep(.015,.018,length(max(q*vec2(.1,1.)-vec2(.012,.002),0.)));
   c=mix(c,mix(vec3(.08,.06,.05),vec3(.94,.91,.85),hole),strip);
 }
 c=mix(vec3(.66)+.24*(c-.5),c,density);
 c=mix(c,vec3(1.,.968,.908),flash);
 float light=1.-smoothstep(0.,.42,abs(v.x+v.y*.31-drift));
 gl_FragColor=vec4(c+(1.-c)*light*shine,1.);
}`;
