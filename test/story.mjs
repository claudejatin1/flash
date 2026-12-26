import {boot,snap} from './lib.mjs'; import {installBot} from './bot.mjs';
export default async ({open,shot})=>{const p=await boot(open,'low'); await installBot(p); for(const i of process.env.M.split(',')){ const r=await p.evaluate(i=>{STRIDEFIRE.SAVE.story=8;STRIDEFIRE.api.story(i);return bot(260)},+i); console.log(i,JSON.stringify(r,null,1)); } }
