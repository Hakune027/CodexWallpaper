import {service} from './main.mjs';

const [port,pid]=process.argv.slice(2).map(Number);
if(!Number.isInteger(port)||port<1024||port>65535||!Number.isSafeInteger(pid)||pid<=0)process.exit(2);
function alive(){
  try{process.kill(pid,0);return true}catch{return false}
}
const timeout=setTimeout(()=>process.exit(3),65000);
await service(port,alive,()=>clearTimeout(timeout),(code=0)=>process.exit(code));
