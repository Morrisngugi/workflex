#!/usr/bin/env python3
from PIL import Image
import os

logo_path = r"e:\Source Code\workpay\Logo.jpeg"
splash_path = r"e:\Source Code\workpay\SplashScreen.jpeg"
android_res = r"e:\Source Code\workpay\android\app\src\main\res"

# Convert logo to PNG for all mipmap densities
densities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']
logo = Image.open(logo_path).convert('RGBA')

for density in densities:
    dest_dir = os.path.join(android_res, f"mipmap-{density}")
    dest_path = os.path.join(dest_dir, "ic_launcher.png")
    logo.save(dest_path, "PNG")
    print(f"Converted Logo to PNG for mipmap-{density}")

# Convert splash screen to PNG for all drawable densities
splash = Image.open(splash_path).convert('RGBA')
drawable_dirs = ['drawable', 'drawable-hdpi', 'drawable-mdpi', 'drawable-xhdpi', 'drawable-xxhdpi', 'drawable-xxxhdpi']

for drawable_dir in drawable_dirs:
    dest_dir = os.path.join(android_res, drawable_dir)
    dest_path = os.path.join(dest_dir, "splash_screen.png")
    splash.save(dest_path, "PNG")
    print(f"Converted SplashScreen to PNG for {drawable_dir}")

print("All images converted successfully!")
