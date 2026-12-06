import { qualityMap } from './ai-config.cjs';
import { assertImagePromptCapacity } from './ai-prompt-capacity.mjs';
export async function directCreative({config,input,image,client}) {
 const prompt=String(input.prompt||'').trim(); if(!prompt||prompt.length>50000) throw new Error('Enter a prompt of up to 50,000 characters.');
 const sizes={'1:1':[1080,1080,'1024x1024'],'4:5':[1080,1350,'1024x1536'],'9:16':[1080,1920,'1024x1536'],'16:9':[1600,900,'1536x1024']};
 const size=sizes[input.ratio]; if(!size||!Object.hasOwn(qualityMap,input.quality)) throw new Error('Invalid canvas or quality.');
 const mode=input.brandingMode; if(!['prompt-only','brand-guided','strict-palette','brand-kit'].includes(mode)) throw new Error('Invalid branding mode.');
 const palette=Array.isArray(input.palette)?input.palette:[]; if(palette.some(c=>!/^#[0-9a-f]{6}$/i.test(c))||palette.length>6) throw new Error('Use up to six valid HEX colours.');
 if(mode==='strict-palette'&&!palette.length) throw new Error('Enter a custom palette.');
 const brand=mode==='brand-kit'?JSON.stringify(input.brandContext||{}):mode==='brand-guided'?String(input.brandInstruction||''):mode==='strict-palette'?`Use only these graphic design colours: ${palette.join(', ')}. Natural photographic colours and neutral tones are allowed.`:'';
 const submittedImagePrompt=[prompt,brand,`Compose complete artwork for ${input.ratio}, with all important content inside safe margins.`,image?String(input.imageInstruction||'Use the supplied reference as instructed by the prompt.'):'',input.nativeLogo?'Leave space for a separately applied native logo; do not draw that logo.':''].filter(Boolean).join('\n\n');
 assertImagePromptCapacity(submittedImagePrompt,config);
 const targetCanvas={width:size[0],height:size[1]};
 if(config.mockMode){const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${size[0]}" height="${size[1]}"><rect width="100%" height="100%" fill="#172435"/><circle cx="50%" cy="45%" r="180" fill="#50C4F8"/><text x="50%" y="75%" text-anchor="middle" fill="white" font-size="42">MOCK ARTWORK</text></svg>`;return {image:'data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64'),mockMode:true,targetCanvas,submittedImagePrompt};}
 let source=image?.buffer; if(!client){const sdk=await import('openai');client=new sdk.default({apiKey:config.apiKey,maxRetries:0,timeout:config.timeout});if(image)source=await sdk.toFile(image.buffer,'reference.png',{type:image.mimetype});}
 const request={model:config.imageModel,prompt:submittedImagePrompt,n:1,size:size[2],quality:qualityMap[input.quality],background:'opaque',output_format:'png'};
 const response=image?await client.images.edit({...request,image:source}):await client.images.generate(request);
 const data=response.data?.[0]?.b64_json;if(typeof data!=='string'||!Buffer.from(data,'base64').subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw new Error('Invalid PNG response.');
 return {image:'data:image/png;base64,'+data,targetCanvas,submittedImagePrompt,mockMode:false};
}
