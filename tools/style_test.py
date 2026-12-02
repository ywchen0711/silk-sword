"""Tries the Song-painting look with the local Animagine XL: a village map seen from above, a hero standing, a portrait.
Each prompt once on its own and once with IP-Adapter holding the colours and brushwork of a style picture.

    C:/sdenv/Scripts/python tools/style_test.py [style.jpg]      -> art/test/*.png
"""
import os, sys, torch
from PIL import Image
from diffusers import StableDiffusionXLPipeline, AutoencoderKL, EulerAncestralDiscreteScheduler
from transformers import CLIPVisionModelWithProjection

M = 'C:/sdmodels'
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'art', 'test')
STYLE = 'traditional chinese painting, gongbi, ink outline, flat muted colors, aged silk, beige background'
NEG = ('lowres, bad anatomy, bad hands, text, signature, watermark, logo, 3d, photo, vivid colors, glossy, shiny, '
       'anime screencap, seal, stamp, calligraphy, chinese text, bishounen, beautiful, detailed eyes, ')
FACE = 'simple face, dot eyes, small eyes, round face, expressionless'
JOBS = {
    'map2': (f'no humans, scenery, from above, village, thatched roof, tiled roof, courtyard, dirt path, willow tree, '
             f'river, {STYLE}, masterpiece', 1536, 896),
    'hero2': (f'1boy, full body, standing, front view, {FACE}, straw hat, white hanfu, black boots, sword at waist, '
              f'green background, simple background, {STYLE}', 832, 1216),
    'girl2': (f'1girl, full body, standing, front view, {FACE}, hair bun, white hanfu, light blue skirt, '
              f'green background, simple background, {STYLE}', 832, 1216),
    'old2': (f'old man, full body, standing, front view, {FACE}, bald, white beard, brown robe, apron, fat, '
             f'green background, simple background, {STYLE}', 832, 1216),
    'face2': (f'1boy, portrait, looking at viewer, {FACE}, young man, hair bun, white hanfu, simple background, '
              f'{STYLE}', 1024, 1024),
}
SEEDS = (7, 21)


def main():
    ref = sys.argv[1] if len(sys.argv) > 1 else None
    os.makedirs(OUT, exist_ok=True)
    enc = CLIPVisionModelWithProjection.from_pretrained(f'{M}/ipadapter/image_encoder', torch_dtype=torch.float16)
    vae = AutoencoderKL.from_single_file(f'{M}/sdxl-vae-fp16-fix.safetensors', torch_dtype=torch.float16)
    P = StableDiffusionXLPipeline.from_single_file(f'{M}/animagine-xl-4.0-opt.safetensors', vae=vae, image_encoder=enc,
                                                   torch_dtype=torch.float16, use_safetensors=True)
    P.scheduler = EulerAncestralDiscreteScheduler.from_config(P.scheduler.config)
    P.load_ip_adapter(f'{M}/ipadapter', subfolder='', weight_name='ip-adapter-plus_sdxl_vit-h.safetensors')
    P.enable_model_cpu_offload()
    P.vae.enable_slicing()
    style = Image.open(ref).convert('RGB') if ref else None
    for name, (prompt, w, h) in JOBS.items():
        for tag, scale in (('ip', 0.5),):
          for seed in SEEDS:
            path = os.path.join(OUT, f'{name}_{tag}{seed}.png')
            if os.path.exists(path):
                continue
            P.set_ip_adapter_scale(scale)
            g = torch.Generator('cuda').manual_seed(seed)
            img = P(prompt=prompt, negative_prompt=NEG, width=w, height=h, num_inference_steps=28, guidance_scale=5.5,
                    ip_adapter_image=style if style is not None else Image.new('RGB', (224, 224), 'white'),
                    generator=g).images[0]
            img.save(path)
            print('saved', path, flush=True)


if __name__ == '__main__':
    main()
