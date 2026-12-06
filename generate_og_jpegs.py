import os
from PIL import Image, ImageOps

TARGET_W = 1200
TARGET_H = 630

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
# Check current directory or parent
if os.path.exists("frontend/public"):
    BASE_DIR = os.path.abspath("frontend/public")
elif os.path.exists(r"E:\proejcts\ssh dev\Kush-Dental-main-new\frontend\public"):
    BASE_DIR = r"E:\proejcts\ssh dev\Kush-Dental-main-new\frontend\public"
else:
    BASE_DIR = "/home/ubuntu/ssh_dev/Kush-Dental-main-new/frontend/public"

OUT_DIR = os.path.join(BASE_DIR, "images", "og")
os.makedirs(OUT_DIR, exist_ok=True)

MAPPINGS = {
    "og-home.jpg": "images/about/reception-lounge.webp",
    "og-about.jpg": "images/about/operatory-suite.webp",
    "og-services.jpg": "images/services/implantology.webp",
    "og-blog.jpg": "images/blog/blog1.webp",
    "og-urgent.jpg": "images/about/reception-lounge.webp",
    "og-dental-implants.jpg": "images/services/dental implants.webp",
    "og-smile-design.jpg": "images/services/smile designing.webp",
    "og-clear-aligners.jpg": "images/services/cosmetic dentistry.webp",
    "og-root-canal.jpg": "images/services/root canal.webp",
    "og-crown-and-bridge.jpg": "images/services/restorative care.webp",
    "og-teeth-whitening.jpg": "images/services/service-whitening.webp",
    "og-dental-cavity.jpg": "images/services/service-cleaning.webp",
    "og-oral-surgery.jpg": "images/gallery/suite-1.webp",
    "og-laser-treatment.jpg": "images/gallery/suite-2.webp",
    "og-cbct-opg.jpg": "images/gallery/suite-3.webp",
    "og-geriatric-care.jpg": "images/gallery/suite-4.webp",
    "og-wisdom-tooth.jpg": "images/services/implantology.webp",
}

for out_name, src_rel in MAPPINGS.items():
    src_path = os.path.join(BASE_DIR, src_rel)
    out_path = os.path.join(OUT_DIR, out_name)
    if not os.path.exists(src_path):
        print("Warning:", src_path, "not found")
        continue

    with Image.open(src_path) as img:
        img_rgb = img.convert("RGB")
        # Center crop & fit to exact 1200x630
        fitted = ImageOps.fit(img_rgb, (TARGET_W, TARGET_H), Image.Resampling.LANCZOS)
        fitted.save(out_path, format="JPEG", quality=88, progressive=True, optimize=True)
        size_kb = os.path.getsize(out_path) / 1024
        print(f"Created {out_name}: {fitted.size} ({size_kb:.1f} KB)")
