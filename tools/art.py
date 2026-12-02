"""Paints the sample's art with the local Animagine XL 4.0, kept to the look of a Song-dynasty painting on aged silk
by IP-Adapter holding art/style_ref.jpg (a crop with no writing in it, so no fake calligraphy is copied).

    C:/sdenv/Scripts/python tools/art.py [names|all] [seed]
        art/raw/<name>.png      the paintings; those on disk are skipped, so a run can be stopped and resumed
"""
import os, sys, torch
from PIL import Image
from diffusers import StableDiffusionXLPipeline, AutoencoderKL, EulerAncestralDiscreteScheduler
from transformers import CLIPVisionModelWithProjection

M = 'C:/sdmodels'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'art', 'raw')
STYLE = 'traditional chinese painting, gongbi, ink outline, flat muted colors, aged silk'
FACE = 'simple face, dot eyes, small eyes, expressionless'
NEG = ('lowres, bad anatomy, bad hands, text, signature, watermark, seal, stamp, calligraphy, chinese text, kanji, '
       '3d, photo, vivid colors, glossy, bishounen, beautiful, detailed eyes, ')
FIG_NEG = 'grass, ground, rock, pedestal, hill, frame, border, multiple views, 2girls, 2boys, '
MAP_NEG = 'people, 1boy, 1girl, person, animal, '
VIEWS = {'front': 'front view, standing', 'side': 'from side, profile, walking, facing left',
         'back': 'from behind, facing away, standing'}
# who: the figure's tags; size: painting size
CHARS = {
    'hero': '1boy, young man, straw hat, white hanfu, light blue trousers, black boots, sword at waist',
    'girl': '1girl, hair bun, white hanfu, light blue skirt, ribbon',
    'oldman': 'old man, fat, bald, white beard, brown robe, apron, round face',
    'fox': 'no humans, animal, fox, grey fox, fox spirit, standing on hind legs, ragged robe, evil grin',
}
MAPS = {
    'village': (f'no humans, scenery, from above, village square, thatched roof house, tiled roof inn, open dirt ground, '
                f'willow tree, stream, wooden bridge, {STYLE}, masterpiece', 1536, 896),
    'field': (f'no humans, scenery, wide shot, open grassland, reeds, distant hills, mist, {STYLE}, masterpiece',
              1344, 768),
}


def jobs(seed):
    for name, (p, w, h) in MAPS.items():
        for s in (seed, seed + 1, seed + 2, seed + 3):
            yield f'{name}_{s}', p, MAP_NEG, w, h, s, ('map', 0.5)
    for cid, who in CHARS.items():
        face = '' if who.startswith('no humans') else FACE + ', '
        for view, v in VIEWS.items():
            f = '' if view == 'back' else face
            neg = FIG_NEG + ('face, eyes, looking at viewer, ' if view == 'back' else '')
            yield (f'{cid}_{view}', f'full body, {v}, {who}, {f}solo, plain background, {STYLE}', neg, 832, 1216,
                   seed, ('style', 0.45))


def main():
    sel = sys.argv[1] if len(sys.argv) > 1 else 'all'
    seed = int(sys.argv[2]) if len(sys.argv) > 2 else 7
    todo = [j for j in jobs(seed) if (sel == 'all' or j[0].split('_')[0] in sel.split(','))
            and not os.path.exists(os.path.join(RAW, j[0] + '.png'))]
    if not todo:
        return
    os.makedirs(RAW, exist_ok=True)
    enc = CLIPVisionModelWithProjection.from_pretrained(f'{M}/ipadapter/image_encoder', torch_dtype=torch.float16)
    vae = AutoencoderKL.from_single_file(f'{M}/sdxl-vae-fp16-fix.safetensors', torch_dtype=torch.float16)
    P = StableDiffusionXLPipeline.from_single_file(f'{M}/animagine-xl-4.0-opt.safetensors', vae=vae, image_encoder=enc,
                                                   torch_dtype=torch.float16, use_safetensors=True)
    P.scheduler = EulerAncestralDiscreteScheduler.from_config(P.scheduler.config)
    P.load_ip_adapter(f'{M}/ipadapter', subfolder='', weight_name='ip-adapter-plus_sdxl_vit-h.safetensors')
    P.enable_model_cpu_offload()
    P.vae.enable_slicing()
    # maps take their look from a painted map with nobody in it: the style picture's people get copied into scenery
    refs = {k: Image.open(os.path.join(ROOT, 'art', f'{k}_ref.jpg')).convert('RGB') for k in ('style', 'map')}
    for name, prompt, neg, w, h, s, (ref, ip) in todo:
        style = refs[ref]
        P.set_ip_adapter_scale(ip)
        g = torch.Generator('cuda').manual_seed(s)
        img = P(prompt=prompt, negative_prompt=neg + NEG, width=w, height=h, num_inference_steps=28,
                guidance_scale=5.5, ip_adapter_image=style, generator=g).images[0]
        img.save(os.path.join(RAW, name + '.png'))
        print('saved', name, flush=True)


if __name__ == '__main__':
    main()
