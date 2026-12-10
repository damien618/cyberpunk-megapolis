// Pitch-local metres. The home side attacks towards positive Z.
const formation = [
  [0,-39], [-18,-21], [-6,-24], [7,-24], [18,-21],
  [-14,-4], [0,-8], [14,-4], [-18,10], [0,14], [18,10],
];
const clamp = (x,lo,hi) => Math.max(lo,Math.min(hi,x));
const distance = (a,b) => Math.hypot(b.x-a.x,b.z-a.z);
const heading = (a,b) => Math.atan2(b.x-a.x,b.z-a.z);
const attack = team => team===0 ? 1 : -1;

export function createMatch() {
  const players = [];
  for (let team=0; team<2; team++) {
    formation.forEach(([x,z],role)=>{
      const sign = attack(team);
      players.push({
        team, role, id:players.length, x:x*sign, z:z*sign, vx:0, vz:0,
        yaw:team*Math.PI, stride:role*1.54, kick:0, dive:0,
      });
    });
  }
  const ball = {x:0,y:.14,z:0,spin:0};
  const score = [0,0];
  let time = 0, owner = players[6], held = 0, flight = null;
  let restart = 0, receivingTeam = 0, cheer = 0, decision = 1;
  let seed = 413;
  function random() {
    seed = (Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  function possess(player) {
    owner = player;
    flight = null;
    held = 0;
    decision = .85+random()*1.35;
  }

  function strike(receiver,x,z,peak,speed) {
    const length = Math.hypot(x-ball.x,z-ball.z);
    flight = {
      team:owner.team, from:owner, receiver, x,z, startX:ball.x, startZ:ball.z,
      elapsed:0, duration:length/speed, peak,
    };
    owner.kick = .38;
    owner.yaw = heading(owner,flight);
    owner = null;
  }

  function choosePlay() {
    const sign = attack(owner.team);
    const goalDistance = 41-sign*owner.z;
    if (goalDistance<20 && Math.abs(owner.x)<15) {
      const aim = (random()<.5?-1:1)*(.65+random()*2.78);
      strike(null,aim,sign*42.3,.35+random()*1.4,21+random()*5);
      return;
    }
    let best = -Infinity, target = null;
    for (const mate of players) {
      if (mate===owner || mate.team!==owner.team || mate.role===0) continue;
      const length = distance(owner,mate);
      if (length<4 || length>34) continue;
      let space = 12;
      for (const other of players) {
        if (other.team!==mate.team) space = Math.min(space,distance(other,mate));
      }
      const forward = sign*(mate.z-owner.z);
      const central = goalDistance<27 ? 1.15 : .18;
      const value = forward*.94+space*.63-Math.abs(mate.x)*central-Math.abs(length-16)*.35+random()*8;
      if (value>best) { best=value; target=mate; }
    }
    if (!target) { decision += .45; return; }
    const d = distance(owner,target);
    const lead = d/19;
    const x = clamp(target.x+target.vx*lead*.55,-23,23);
    const z = clamp(target.z+sign*lead*2.6,-36,36);
    strike(target,x,z,d>21?1.95:.23,16+random()*4);
  }

  function advanceBall(dt) {
    const f = flight;
    f.elapsed += dt;
    const t = Math.min(1,f.elapsed/f.duration);
    ball.x = f.startX+(f.x-f.startX)*t;
    ball.z = f.startZ+(f.z-f.startZ)*t;
    ball.y = .14+4*f.peak*t*(1-t);
    if (f.receiver) {
      for (const p of players) {
        if (p.team!==f.team && ball.y<1.1 && distance(p,ball)<.68) {
          possess(p);
          return;
        }
      }
      if (t===1 || (t>.7 && distance(ball,f.receiver)<.55)) possess(f.receiver);
      return;
    }
    const keeper = players[(1-f.team)*11];
    if (ball.y<2.2 && distance(keeper,ball)<.85+Math.abs(keeper.dive)*.7) {
      possess(keeper);
      return;
    }
    if (t===1) {
      score[f.team]++;
      receivingTeam = 1-f.team;
      flight = null;
      cheer = 3.7;
      restart = 5.5;
    }
  }

  function step(dt) {
    time += dt;
    cheer = Math.max(0,cheer-dt);
    const bx = ball.x, bz = ball.z;
    if (restart>0) {
      restart = Math.max(0,restart-dt);
      if (!restart) {
        ball.x = ball.z = 0;
        possess(players[receivingTeam*11+9]);
      }
    }
    const team = owner?.team ?? flight?.team ?? receivingTeam;
    let marker = null, nearest = Infinity;
    if (owner && owner.role!==0) {
      for (const p of players) {
        if (p.team===team || !p.role) continue;
        const d = distance(p,owner);
        if (d<nearest) { marker=p; nearest=d; }
      }
    }
    for (const p of players) {
      const sign = attack(p.team);
      const [lane,depth] = formation[p.role];
      const attacking = team===p.team;
      const goalkeeper = p.role===0;
      let speed = 4.45;
      let x = lane*sign+bx*.26+Math.sin(time*.81+p.id*7)*1.8;
      let z = depth*sign+bz*.56+(attacking?5:-2)*sign+Math.sin(time+p.id)*1.45;
      if (goalkeeper) {
        const shot = flight && !flight.receiver && !attacking;
        x = clamp(bx*.19,-2.45,2.45);
        z = -sign*(37.6+clamp(-sign*bz/18,0,1.8));
        if (shot && flight.elapsed>flight.duration*.47) {
          x = flight.x;
          speed = 5.1;
          p.dive = Math.sign(x-p.x)*Math.min(1,Math.abs(x-p.x));
        } else p.dive *= Math.exp(-5*dt);
      } else if (restart>0) {
        x = lane*sign;
        z = sign*Math.min(-2,depth-9);
        speed = 7.6;
        if (p.role===9 && p.team===receivingTeam) {
          x = 0; z = -sign*.5;
        }
      } else if (p===owner) {
        x = p.x*.42+Math.sin(1.6*time)*2;
        z = sign*39;
        speed = 5.8;
      } else if (p===flight?.receiver) {
        x = flight.x; z = flight.z; speed = 7.1;
      } else if (p===marker) {
        x = owner.x; z = owner.z+sign*-.32; speed = 5.65;
      } else if (attacking && p.role>=8) {
        x *= clamp(1.1-bz*sign*.024,.39,1);
        z = sign*Math.min(36,Math.max(10,bz*sign+8)+Math.sin(p.id+time)*2);
      }
      x = clamp(x,-24,24);
      z = clamp(z,-39.6,39.6);
      let dx = x-p.x, dz = z-p.z;
      // Keep teammates apart without diverting a defender from a tackle.
      for (const q of players) {
        if (q===p || q===owner || Math.abs(p.x-q.x)>1.6 || Math.abs(p.z-q.z)>1.6) continue;
        const d = distance(p,q);
        if (d<1.6 && d>.001) {
          const push = (1.6-d)*2/d;
          dx += (p.x-q.x)*push; dz += (p.z-q.z)*push;
        }
      }
      const rate = Math.min(3,speed/Math.max(.01,Math.hypot(dx,dz)));
      const blend = 1-Math.exp(-6*dt);
      p.vx += (dx*rate-p.vx)*blend;
      p.vz += (dz*rate-p.vz)*blend;
      p.x += p.vx*dt; p.z += p.vz*dt;
      p.kick = Math.max(0,p.kick-dt);
      const pace = Math.hypot(p.vx,p.vz);
      p.stride += pace*dt*2.65;
      const facing = pace>1.5 && !goalkeeper ? Math.atan2(p.vx,p.vz) : heading(p,ball);
      const delta = facing-p.yaw;
      if (p.kick<.19) p.yaw += Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-10*dt));
    }
    if (owner) {
      held += dt;
      const touch = .53+.14*Math.sin(owner.stride*2);
      const dx = owner.x+Math.sin(owner.yaw)*touch-ball.x;
      const dz = owner.z+Math.cos(owner.yaw)*touch-ball.z;
      const follow = Math.min(1,dt*14/Math.max(.75,Math.hypot(dx,dz)));
      ball.x += dx*follow; ball.z += dz*follow;
      ball.y = .14+.04*Math.abs(Math.sin(owner.stride));
      if (marker && nearest<.78 && held>.55) possess(marker);
      else if (held>=decision || (nearest<1.65 && held>.5)) choosePlay();
    } else if (flight) advanceBall(dt);
    ball.spin += Math.hypot(ball.x-bx,ball.z-bz)/.14;
  }

  ball.x=owner.x; ball.z=owner.z+.5;
  return {
    players,ball,score,
    get time() { return time; },
    get cheer() { return cheer; },
    get restarting() { return restart>0; },
    update(dt) {
      while (dt>0) {
        const slice = Math.min(dt,1/60);
        step(slice);
        dt -= slice;
      }
    },
  };
}
