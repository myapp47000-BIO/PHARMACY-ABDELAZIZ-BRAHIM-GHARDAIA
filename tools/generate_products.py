#!/usr/bin/env python3
"""Generates the bespoke SVG product illustrations used by the storefront."""
from pathlib import Path
import math

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "products"
OUT.mkdir(parents=True, exist_ok=True)

FONT = "Arial, 'Segoe UI', Tahoma, sans-serif"
ARFONT = "'Segoe UI', Tahoma, 'Noto Sans Arabic', Arial, sans-serif"


def text(x, y, s, size=22, fill="#0F172A", weight="700", anchor="middle", ls="0", font=FONT, opacity=1):
    s = (s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"))
    return (f'<text x="{x}" y="{y}" font-family="{font}" font-size="{size}" font-weight="{weight}" '
            f'fill="{fill}" text-anchor="{anchor}" letter-spacing="{ls}" opacity="{opacity}">{s}</text>')


def bg(c1, c2, d1, d2, motif="dots", motif_color="#0F766E"):
    parts = [
        '<defs>',
        f'<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{c1}"/><stop offset="1" stop-color="{c2}"/></linearGradient>',
        '</defs>',
        '<rect width="600" height="600" fill="url(#bg)"/>',
        f'<circle cx="510" cy="86" r="168" fill="{d1}" opacity=".62"/>',
        f'<circle cx="66" cy="540" r="150" fill="{d2}" opacity=".55"/>',
    ]
    if motif == "dots":
        for ix in range(4):
            for iy in range(5):
                parts.append(f'<circle cx="{64 + ix*17}" cy="{78 + iy*17}" r="3" fill="{motif_color}" opacity=".28"/>')
        parts.append(f'<circle cx="520" cy="500" r="52" fill="none" stroke="{d1}" stroke-width="16" opacity=".9"/>')
    elif motif == "ring":
        parts.append(f'<circle cx="86" cy="102" r="50" fill="none" stroke="{motif_color}" stroke-width="2.5" opacity=".28"/>')
        parts.append(f'<circle cx="86" cy="102" r="34" fill="none" stroke="{motif_color}" stroke-width="2" opacity=".2" stroke-dasharray="2 8" stroke-linecap="round"/>')
        parts.append(f'<path d="M490 470 q38 -32 72 0" fill="none" stroke="{d1}" stroke-width="14" stroke-linecap="round" opacity=".95"/>')
    elif motif == "wave":
        parts.append(f'<path d="M-20 470 Q80 420 170 470 T360 470 T550 470 T720 470" fill="none" stroke="{motif_color}" stroke-width="3" opacity=".14"/>')
        parts.append(f'<path d="M-20 495 Q80 445 170 495 T360 495 T550 495 T720 495" fill="none" stroke="{motif_color}" stroke-width="3" opacity=".1"/>')
        parts.append(f'<circle cx="92" cy="110" r="7" fill="{motif_color}" opacity=".25"/>')
        parts.append(f'<circle cx="120" cy="82" r="4" fill="{motif_color}" opacity=".2"/>')
    elif motif == "plus":
        for (x, y, s) in [(86, 96, 12), (508, 500, 10), (518, 118, 7)]:
            parts.append(f'<path d="M{x-s} {y} h{2*s} M{x} {y-s} v{2*s}" stroke="{motif_color}" stroke-width="5" stroke-linecap="round" opacity=".22"/>')
        parts.append(f'<circle cx="508" cy="500" r="44" fill="none" stroke="{d1}" stroke-width="2" opacity=".7"/>')
    elif motif == "leaf":
        parts.append(f'<path d="M70 140 C40 90 80 60 126 64 C128 110 108 142 70 140Z" fill="{motif_color}" opacity=".16"/>')
        parts.append(f'<path d="M70 140 C82 112 100 88 126 64" fill="none" stroke="{motif_color}" stroke-width="2.5" opacity=".24"/>')
        parts.append(f'<path d="M510 486 C540 446 566 458 560 500 C526 514 506 504 510 486Z" fill="{d1}" opacity=".9"/>')
    elif motif == "mzab":
        for (x, y) in [(86, 100), (510, 104), (514, 496)]:
            parts.append(f'<path d="M{x} {y-26} l26 26 l-26 26 l-26 -26 Z" fill="none" stroke="{motif_color}" stroke-width="2.5" opacity=".22"/>')
            parts.append(f'<path d="M{x} {y-13} l13 13 l-13 13 l-13 -13 Z" fill="{motif_color}" opacity=".14"/>')
    elif motif == "sparkle":
        for (x, y, s) in [(92, 100, 16), (508, 500, 12), (520, 100, 8)]:
            parts.append(f'<path d="M{x} {y-s} Q{x+3} {y-3} {x+s} {y} Q{x+3} {y+3} {x} {y+s} Q{x-3} {y+3} {x-s} {y} Q{x-3} {y-3} {x} {y-s}Z" fill="{motif_color}" opacity=".2"/>')
        parts.append(f'<circle cx="500" cy="490" r="46" fill="none" stroke="{d1}" stroke-width="2" opacity=".7"/>')
    return "\n".join(parts)


def frame(label):
    """Common SVG wrapper; gradients are injected by the generator."""
    return label


def shadow_defs():
    return ('<filter id="shadow" x="-30%" y="-30%" width="160%" height="180%">'
            '<feDropShadow dx="0" dy="16" stdDeviation="15" flood-color="#0F172A" flood-opacity=".2"/></filter>'
            '<filter id="soft" x="-50%" y="-50%" width="200%" height="200%">'
            '<feGaussianBlur stdDeviation="18"/></filter>')


def ground(cx=300, cy=514, rx=150, ry=22, op=".16"):
    return f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="#0F172A" opacity="{op}"/><ellipse cx="{cx}" cy="{cy}" rx="{rx-38}" ry="{max(4,ry-10)}" fill="#0F172A" opacity=".12"/>'


def svg_doc(defs, body, title):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" role="img" aria-label="{title}">'
            f'<defs>{shadow_defs()}{defs}</defs>{body}</svg>')


def pump_bottle(b1, b2, cap, label_lines, brand, size_txt, accent="#0F766E", text_fill="#0F172A", body_opacity="1", badge=None):
    g = (f'<linearGradient id="body" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{b2}"/><stop offset=".28" stop-color="{b1}"/><stop offset=".72" stop-color="{b1}"/><stop offset="1" stop-color="{b2}"/></linearGradient>'
         f'<linearGradient id="cap" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{cap}" stop-opacity=".72"/><stop offset=".4" stop-color="{cap}"/><stop offset="1" stop-color="{cap}" stop-opacity=".82"/></linearGradient>')
    s = []
    # pump head + neck
    s.append(f'<path d="M294 92 h14 a12 12 0 0 1 12 12 v14 h-8 v-10 a5 5 0 0 0 -5 -5 h-13z" fill="url(#cap)"/>')
    s.append(f'<path d="M283 94 h52 a11 11 0 0 1 11 11 v7 h-44 l-19 8 v-15 a11 11 0 0 1 11 -11z" fill="url(#cap)"/>')
    s.append(f'<rect x="290" y="118" width="20" height="44" fill="{cap}" opacity=".85"/>')
    s.append(f'<rect x="262" y="158" width="76" height="30" rx="12" fill="url(#cap)"/>')
    for i in range(5):
        s.append(f'<rect x="{270 + i*13}" y="163" width="4" height="20" rx="2" fill="#fff" opacity=".16"/>')
    # body
    s.append(f'<path d="M238 226 Q238 192 270 188 L330 188 Q362 192 362 226 L374 470 Q374 500 344 500 L256 500 Q226 500 226 470 Z" fill="url(#body)" opacity="{body_opacity}"/>')
    # liquid window / highlight
    s.append(f'<rect x="242" y="214" width="16" height="258" rx="8" fill="#fff" opacity=".3"/>')
    s.append(f'<path d="M352 214 q10 14 12 36 l9 204 q2 22 -12 30 q10 -26 6 -54 l-13 -216z" fill="#0F172A" opacity=".12"/>')
    # label
    s.append(f'<rect x="248" y="288" width="104" height="158" rx="18" fill="#FFFFFF" opacity=".97"/>')
    s.append(f'<rect x="266" y="303" width="68" height="23" rx="11.5" fill="{accent}" opacity=".12"/>')
    s.append(text(300, 319, brand.upper(), 11, accent, "700", ls="1.2"))
    y = 350 if len(label_lines) <= 3 else 344
    step = 23 if len(label_lines) <= 3 else 21
    fs = 17 if len(label_lines) <= 3 else 15
    for ln in label_lines:
        s.append(text(300, y, ln, fs if len(ln) < 11 else fs - 2, text_fill, "700"))
        y += step
    last = y - step
    div_y = min(419, last + 18)
    s.append(f'<rect x="276" y="{div_y}" width="48" height="3" rx="1.5" fill="{accent}" opacity=".5"/>')
    s.append(text(300, min(438, div_y + 19), size_txt, 11, "#64748B", "600"))
    if badge:
        s.append(f'<circle cx="356" cy="270" r="30" fill="{badge[1]}"/>')
        s.append(text(356, 276, badge[0], 14, "#fff", "800"))
    return g, "".join(s)


def tube(b1, b2, cap, label, brand, accent, text_fill="#0F172A", extra_lines=None, small=False, pill_bg=None):
    g = (f'<linearGradient id="body" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{b2}"/><stop offset=".28" stop-color="{b1}"/><stop offset=".7" stop-color="{b1}"/><stop offset="1" stop-color="{b2}"/></linearGradient>'
         f'<linearGradient id="cap" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{cap}" stop-opacity=".8"/><stop offset=".4" stop-color="{cap}"/><stop offset="1" stop-color="{cap}" stop-opacity=".82"/></linearGradient>')
    s = []
    s.append(f'<rect x="238" y="146" width="124" height="26" rx="8" fill="{b2}"/>')
    for i in range(11):
        s.append(f'<rect x="{245 + i*10}" y="151" width="3" height="15" rx="1.5" fill="#fff" opacity=".25"/>')
    s.append('<path d="M246 166 Q300 178 354 166 L378 450 Q378 468 360 468 L240 468 Q222 468 222 450 Z" fill="url(#body)"/>')
    s.append('<path d="M250 180 q6 10 7 26 l18 238 q1 10 10 12 l-38 0 q-4 0 -4 -8 Z" fill="#fff" opacity=".24"/>')
    s.append('<path d="M354 180 q-4 14 -3 32 l10 228 q0 16 -10 24 q24 -2 26 -22 Z" fill="#0F172A" opacity=".1"/>')
    # cap
    s.append('<rect x="244" y="458" width="112" height="56" rx="16" fill="url(#cap)"/>')
    for i in range(7):
        s.append(f'<rect x="{256 + i*15}" y="470" width="5" height="32" rx="2.5" fill="#fff" opacity=".14"/>')
    s.append('<rect x="244" y="458" width="112" height="10" fill="#0F172A" opacity=".12"/>')
    # brand pill
    b = 238 if not small else 250
    s.append(f'<rect x="{300-len(brand)*5.2-14}" y="{b-17}" width="{len(brand)*10.4+28}" height="26" rx="13" fill="#fff" opacity=".22"/>')
    s.append(text(300, b + 2, brand.upper(), 12, text_fill, "700", ls="1.2"))
    y = b + 50
    for ln in (label if isinstance(label, list) else [label]):
        s.append(text(300, y, ln, 27 if len(ln) <= 8 else 21, accent if len(label) > 1 else text_fill, "800"))
        y += 34
    if extra_lines:
        w = min(146, len(extra_lines) * 6.2 + 24)
        s.append(f'<rect x="{300 - w/2:.1f}" y="{y-16}" width="{w:.1f}" height="25" rx="12.5" fill="{pill_bg or accent}"/>')
        s.append(text(300, y + 0.5, extra_lines, 10.2, "#fff", "700", ls=".1"))
    return g, "".join(s)


def jar(b1, b2, lid1, lid2, label_big, brand, accent, arabic=None):
    g = (f'<linearGradient id="body" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{b2}"/><stop offset=".3" stop-color="{b1}"/><stop offset=".72" stop-color="{b1}"/><stop offset="1" stop-color="{b2}"/></linearGradient>'
         f'<linearGradient id="lid" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{lid2}"/><stop offset=".32" stop-color="{lid1}"/><stop offset=".72" stop-color="{lid1}"/><stop offset="1" stop-color="{lid2}"/></linearGradient>')
    s = []
    s.append('<rect x="184" y="292" width="232" height="186" rx="44" fill="url(#body)"/>')
    s.append('<rect x="202" y="308" width="22" height="142" rx="11" fill="#fff" opacity=".28"/>')
    s.append('<path d="M386 310 q20 34 18 86 q-2 46 -22 64 q16 -44 12 -88 q-2 -38 -8 -62z" fill="#0F172A" opacity=".1"/>')
    s.append('<rect x="172" y="466" width="256" height="24" rx="12" fill="#0F172A" opacity=".09"/>')
    # lid
    s.append('<rect x="192" y="232" width="216" height="88" rx="28" fill="url(#lid)"/>')
    s.append('<rect x="192" y="290" width="216" height="18" fill="#0F172A" opacity=".12"/>')
    s.append('<rect x="214" y="244" width="24" height="36" rx="12" fill="#fff" opacity=".26"/>')
    for i in range(10):
        s.append(f'<rect x="{220 + i*18}" y="262" width="4" height="56" rx="2" fill="#fff" opacity=".08"/>')
    # label
    s.append('<rect x="218" y="334" width="164" height="112" rx="24" fill="#fff" opacity=".96"/>')
    s.append(text(300, 361, brand.upper(), 11, accent, "700", ls="1.3"))
    s.append(text(300, 397, label_big, 32, "#0F172A", "800"))
    s.append(text(300, 422, arabic or "CRÈME HYDRATANTE", 11.5, "#64748B", "600"))
    s.append(f'<rect x="276" y="432" width="48" height="3" rx="1.5" fill="{accent}" opacity=".6"/>')
    return g, "".join(s)


def dropper(b1, b2, cap, label_big, brand, accent):
    g = (f'<linearGradient id="body" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{b2}"/><stop offset=".28" stop-color="{b1}"/><stop offset=".66" stop-color="{b1}"/><stop offset="1" stop-color="{b2}"/></linearGradient>'
         '<linearGradient id="label" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#F6EBD9"/><stop offset=".5" stop-color="#FFF9EF"/><stop offset="1" stop-color="#EAD7BB"/></linearGradient>')
    s = []
    s.append(f'<rect x="288" y="84" width="24" height="72" rx="12" fill="{cap}"/>')
    s.append(f'<path d="M272 150 h56 a8 8 0 0 1 8 8 v28 h-72 v-28 a8 8 0 0 1 8 -8z" fill="{cap}"/>')
    for i in range(5):
        s.append(f'<rect x="{278 + i*10}" y="160" width="3.5" height="20" rx="1.5" fill="#fff" opacity=".16"/>')
    s.append(f'<rect x="276" y="188" width="48" height="24" fill="{cap}" opacity=".9"/>')
    s.append(f'<path d="M238 260 Q238 226 274 216 L326 216 Q362 226 362 260 L366 464 Q366 496 334 498 L266 498 Q234 496 234 464 Z" fill="url(#body)"/>')
    s.append('<rect x="250" y="236" width="16" height="236" rx="8" fill="#fff" opacity=".28"/>')
    s.append('<path d="M350 240 q8 18 8 46 l2 182 q0 20 -10 28 q8 -30 5 -58 l-7 -198z" fill="#0F172A" opacity=".14"/>')
    s.append('<rect x="248" y="300" width="104" height="138" rx="12" fill="url(#label)"/>')
    s.append(f'<rect x="268" y="313" width="64" height="20" rx="10" fill="{accent}" opacity=".16"/>')
    s.append(text(300, 328, brand.upper(), 10.5, accent, "700", ls="1.1"))
    s.append(text(300, 364, label_big[0], 24, "#5B3A1E", "800"))
    s.append(text(300, 390, label_big[1], 15, "#5B3A1E", "600"))
    s.append(f'<path d="M276 408 q12 -10 24 0 q12 10 24 0" fill="none" stroke="{accent}" stroke-width="2.5" stroke-linecap="round"/>')
    s.append(text(300, 430, "100 ml", 11, "#7C5B3B", "600"))
    return g, "".join(s)


def serum_box_ampoules():
    g = ('<linearGradient id="box" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3CA7D8"/><stop offset="1" stop-color="#1B6FA8"/></linearGradient>'
         '<linearGradient id="amp" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#BFE6F7"/><stop offset=".5" stop-color="#F7FDFF"/><stop offset="1" stop-color="#A9D8EF"/></linearGradient>')
    s = []
    s.append('<g transform="rotate(-4 300 320)"><rect x="170" y="176" width="236" height="300" rx="24" fill="url(#box)"/>')
    s.append('<path d="M170 400 Q240 360 300 394 T406 388 L406 452 Q406 476 382 476 L194 476 Q170 476 170 452Z" fill="#fff" opacity=".14"/>')
    s.append('<rect x="192" y="196" width="18" height="256" rx="9" fill="#fff" opacity=".18"/>')
    s.append('<circle cx="352" cy="228" r="22" fill="#fff" opacity=".2"/>')
    s.append('<path d="M352 214 v28 M338 228 h28" stroke="#fff" stroke-width="6" stroke-linecap="round"/>')
    s.append(text(262, 268, "SÉRUM", 31, "#fff", "800", ls="1"))
    s.append(text(262, 302, "PHYSIOLOGIQUE", 16.5, "#E3F5FF", "700", ls="1.2"))
    s.append('<rect x="218" y="320" width="118" height="3" rx="1.5" fill="#fff" opacity=".5"/>')
    s.append(text(262, 350, "Stérile • Isotonique", 13, "#E3F5FF", "600"))
    s.append(text(262, 420, "20", 46, "#fff", "800"))
    s.append(text(302, 402, "unidoses", 13, "#E3F5FF", "700", anchor="start"))
    s.append(text(302, 420, "5 ml", 13, "#E3F5FF", "700", anchor="start"))
    s.append('</g>')
    # ampoules strip
    s.append('<g transform="translate(355 330) rotate(14)">')
    for i in range(4):
        x = i * 34
        s.append(f'<g transform="translate({x} 30) rotate({i*2-3})">')
        s.append('<path d="M6 40 Q6 20 16 14 L16 0 h10 v14 Q36 20 36 40 L36 150 Q36 164 21 166 Q6 164 6 150Z" fill="url(#amp)" stroke="#6FB5D6" stroke-width="2"/>')
        s.append('<rect x="14" y="78" width="14" height="46" rx="6" fill="#3CA7D8" opacity=".25"/>')
        s.append('<rect x="11" y="20" width="5" height="110" rx="2.5" fill="#fff" opacity=".75"/>')
        s.append('</g>')
    s.append('</g>')
    return g, "".join(s)


def pansements_box():
    g = ('<linearGradient id="box" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F3E3C8"/><stop offset="1" stop-color="#DCC29B"/></linearGradient>'
         '<linearGradient id="band" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE9CF"/><stop offset="1" stop-color="#EBC89F"/></linearGradient>')
    s = []
    s.append('<g transform="rotate(3 300 320)">')
    s.append('<rect x="178" y="168" width="228" height="290" rx="22" fill="url(#box)"/>')
    s.append('<rect x="178" y="168" width="228" height="72" rx="22" fill="#0F766E"/>')
    s.append('<rect x="178" y="214" width="228" height="26" fill="#0F766E"/>')
    s.append(text(292, 200, "MEDIPROTECT", 13, "#D7F5EF", "700", ls="2"))
    s.append(text(292, 225, "PANSEMENTS", 23, "#fff", "800", ls="1"))
    s.append(text(292, 276, "IMPERMÉABLES", 14, "#0F766E", "700", ls="1.4"))
    # bandage illustration on box
    s.append('<g transform="rotate(-28 292 342)">')
    s.append('<rect x="190" y="318" width="204" height="50" rx="25" fill="#FFF7EB" stroke="#D9BE97" stroke-width="2"/>')
    s.append('<rect x="262" y="324" width="60" height="38" rx="8" fill="#E8C79D"/>')
    for (x, y) in [(215, 334), (222, 352), (232, 334), (355, 336), (364, 352), (374, 336), (218, 343), (360, 344)]:
        s.append(f'<circle cx="{x}" cy="{y}" r="2.4" fill="#C7A67D"/>')
    s.append('</g>')
    s.append('<circle cx="330" cy="414" r="28" fill="#0F766E"/>')
    s.append(text(330, 424, "40", 25, "#fff", "800"))
    s.append('</g>')
    # actual bandage in front
    s.append('<g transform="rotate(-13 300 486)">')
    s.append('<rect x="168" y="458" width="264" height="62" rx="31" fill="url(#band)" stroke="#D5AE80" stroke-width="2"/>')
    s.append('<rect x="258" y="468" width="84" height="42" rx="10" fill="#F1D4AC"/>')
    s.append('<rect x="262" y="472" width="76" height="34" rx="8" fill="none" stroke="#D8B184" stroke-width="1.5" stroke-dasharray="3 4"/>')
    for (x, y) in [(188, 480), (198, 502), (206, 478), (216, 500), (384, 480), (393, 500), (402, 478), (412, 498)]:
        s.append(f'<circle cx="{x}" cy="{y}" r="2.8" fill="#C9A377"/>')
    s.append('</g>')
    return g, "".join(s)


def first_aid_bag():
    g = ('<linearGradient id="bag" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#EF6A63"/><stop offset="1" stop-color="#C83E45"/></linearGradient>'
         '<linearGradient id="bagside" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#B23239"/><stop offset="1" stop-color="#9E2930"/></linearGradient>')
    s = []
    # handle
    s.append('<path d="M236 238 v-38 a64 64 0 0 1 128 0 v38" fill="none" stroke="#8E252B" stroke-width="24" stroke-linecap="round"/>')
    s.append('<path d="M236 238 v-38 a64 64 0 0 1 128 0 v38" fill="none" stroke="#C9464B" stroke-width="10" stroke-linecap="round" opacity=".8"/>')
    s.append('<rect x="136" y="232" width="328" height="252" rx="56" fill="url(#bag)"/>')
    s.append('<rect x="150" y="246" width="300" height="70" rx="34" fill="#fff" opacity=".1"/>')
    # zipper
    s.append('<path d="M162 296 H438" stroke="#7E1F25" stroke-width="7" stroke-linecap="round"/>')
    s.append('<path d="M162 296 H438" stroke="#FFD8D2" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="3 7"/>')
    s.append('<rect x="378" y="282" width="22" height="28" rx="7" fill="#F4C15A"/>')
    # front pocket
    s.append('<rect x="188" y="336" width="224" height="118" rx="34" fill="url(#bagside)" opacity=".72"/>')
    s.append('<circle cx="300" cy="392" r="48" fill="#fff"/>')
    s.append('<path d="M288 368 h24 v14 h14 v20 h-14 v14 h-24 v-14 h-14 v-20 h14z" fill="#D8444B"/>')
    # side tabs
    s.append('<rect x="116" y="344" width="36" height="88" rx="18" fill="#B23239"/>')
    s.append('<rect x="448" y="344" width="36" height="88" rx="18" fill="#B23239"/>')
    s.append(text(300, 464, "PREMIERS SECOURS", 12, "#FFE3DF", "700", ls="1.6"))
    return g, "".join(s)


def pill_bottle(b1, b2, cap, label_lines, brand, accent, softgels=None, cap_color="#fff", text_fill="#0F172A"):
    g = (f'<linearGradient id="body" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{b2}"/><stop offset=".3" stop-color="{b1}"/><stop offset=".72" stop-color="{b1}"/><stop offset="1" stop-color="{b2}"/></linearGradient>'
         f'<linearGradient id="cap" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{cap}" stop-opacity=".86"/><stop offset=".35" stop-color="{cap_color}"/><stop offset=".7" stop-color="{cap_color}"/><stop offset="1" stop-color="{cap}" stop-opacity=".84"/></linearGradient>')
    s = []
    # shoulder + neck
    s.append(f'<path d="M258 248 Q262 218 284 212 L316 212 Q338 218 342 248Z" fill="url(#body)"/>')
    s.append(f'<rect x="270" y="196" width="60" height="42" fill="{b2}"/>')
    for i in range(4):
        s.append(f'<rect x="{270+i*16}" y="200" width="4" height="34" rx="2" fill="#fff" opacity=".12"/>')
    # cap
    s.append('<rect x="250" y="154" width="100" height="68" rx="18" fill="url(#cap)"/>')
    for i in range(6):
        s.append(f'<rect x="{262 + i*13}" y="164" width="4" height="46" rx="2" fill="#0F172A" opacity=".08"/>')
    s.append('<rect x="250" y="206" width="100" height="12" rx="6" fill="#0F172A" opacity=".14"/>')
    # body
    s.append(f'<path d="M222 274 Q222 246 252 246 L348 246 Q378 246 378 274 L378 468 Q378 498 348 498 L252 498 Q222 498 222 468Z" fill="url(#body)"/>')
    s.append('<rect x="238" y="264" width="16" height="214" rx="8" fill="#fff" opacity=".28"/>')
    s.append('<path d="M360 270 q8 18 7 42 l-2 152 q0 20 -12 28 q12 -34 9 -64 l-6 -158z" fill="#0F172A" opacity=".12"/>')
    # label
    s.append('<rect x="238" y="296" width="124" height="146" rx="18" fill="#fff" opacity=".97"/>')
    s.append(f'<rect x="266" y="308" width="68" height="21" rx="10.5" fill="{accent}" opacity=".13"/>')
    s.append(text(300, 323, brand.upper(), 10.5, accent, "700", ls="1.1"))
    y = 354
    for ln, size in label_lines:
        s.append(text(300, y, ln, size, text_fill, "800"))
        y += 23 if size < 20 else 28
    s.append(f'<rect x="274" y="414" width="52" height="3" rx="1.5" fill="{accent}" opacity=".55"/>')
    s.append(text(300, 432, "60 gélules" if len(label_lines) < 3 else "Complément alimentaire", 9.8, "#64748B", "600"))
    # softgels or capsules in front
    if softgels:
        for (cx, cy, rot, col, hi) in softgels:
            s.append(f'<g transform="rotate({rot} {cx} {cy})">')
            s.append(f'<ellipse cx="{cx}" cy="{cy}" rx="32" ry="17" fill="{col}" stroke="#0F172A" stroke-opacity=".15" stroke-width="2"/>')
            s.append(f'<ellipse cx="{cx-8}" cy="{cy-5}" rx="14" ry="4.5" fill="{hi}" opacity=".65"/>')
            s.append('</g>')
    return g, "".join(s)


def tensiometre():
    g = ('<linearGradient id="dev" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#DDE9E8"/></linearGradient>'
         '<linearGradient id="cuff" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#142F3E"/><stop offset=".45" stop-color="#27566A"/><stop offset="1" stop-color="#122B39"/></linearGradient>'
         '<linearGradient id="lcd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#DDF7EE"/><stop offset="1" stop-color="#BCE6D8"/></linearGradient>')
    s = []
    # hose + cuff
    s.append('<path d="M344 330 C386 344 382 392 408 398" fill="none" stroke="#234D5E" stroke-width="12" stroke-linecap="round"/>')
    s.append('<path d="M344 330 C386 344 382 392 408 398" fill="none" stroke="#4C7C8D" stroke-width="4" stroke-linecap="round" opacity=".6"/>')
    s.append('<rect x="398" y="236" width="124" height="206" rx="34" fill="url(#cuff)"/>')
    s.append('<ellipse cx="426" cy="300" rx="14" ry="42" fill="#0F172A" opacity=".22"/>')
    s.append('<path d="M446 250 q22 0 22 22 v134 q0 22 -22 22 q12 -22 12 -44 v-90 q0 -22 -12 -44z" fill="#fff" opacity=".13"/>')
    s.append('<rect x="466" y="286" width="40" height="72" rx="12" fill="#fff" opacity=".12"/>')
    s.append('<path d="M476 300 h20 M476 314 h20 M476 328 h20 M476 342 h20" stroke="#9AC6D6" stroke-width="3" opacity=".4" stroke-linecap="round"/>')
    # device
    s.append('<rect x="118" y="176" width="256" height="272" rx="42" fill="url(#dev)"/>')
    s.append('<rect x="130" y="188" width="232" height="248" rx="34" fill="none" stroke="#fff" stroke-width="3" opacity=".9"/>')
    s.append('<rect x="150" y="210" width="192" height="128" rx="20" fill="url(#lcd)" stroke="#A7CFC4" stroke-width="2"/>')
    s.append(text(206, 275, "120", 40, "#0B3B38", "800", anchor="end"))
    s.append(text(218, 275, "80", 26, "#0F766E", "800", anchor="start"))
    s.append(text(206, 297, "SYS", 11, "#3C6B65", "700", anchor="end", ls="1"))
    s.append(text(218, 297, "DIA", 11, "#3C6B65", "700", anchor="start", ls="1"))
    s.append('<path d="M296 262 c-7 -9 -22 -3 -22 8 c0 11 22 22 22 22 s22 -11 22 -22 c0 -11 -15 -17 -22 -8z" fill="#D97706" transform="translate(-4 -4) scale(.86) translate(50 40)"/>')
    s.append(text(302, 304, "76", 22, "#0B3B38", "800"))
    s.append(text(302, 319, "pouls/min", 9, "#3C6B65", "600"))
    # buttons
    s.append('<circle cx="190" cy="382" r="27" fill="#0F766E"/><circle cx="190" cy="382" r="27" fill="none" stroke="#0B5F59" stroke-width="5" opacity=".5"/>')
    s.append('<path d="M176 382 a14 14 0 1 1 4 10" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M178 370 l2 12 l12 -1" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>')
    s.append('<rect x="238" y="356" width="86" height="46" rx="23" fill="#E7F3F1" stroke="#C7DFDA" stroke-width="2"/>')
    s.append(text(281, 385, "START", 15, "#0F766E", "800", ls="1.2"))
    s.append(text(218, 431, "MediHome", 13, "#64748B", "700", anchor="middle", ls="1"))
    s.append('<circle cx="324" cy="430" r="4" fill="#D97706"/>')
    # cuff connector
    s.append('<rect x="356" y="296" width="28" height="22" rx="8" fill="#9FB8BF"/>')
    return g, "".join(s)


def glucometre():
    g = ('<linearGradient id="dev" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#DCE9EC"/></linearGradient>'
         '<linearGradient id="lcd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#12414B"/><stop offset="1" stop-color="#0B2C35"/></linearGradient>'
         '<linearGradient id="vial" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#0B6C69"/><stop offset=".4" stop-color="#14918C"/><stop offset="1" stop-color="#0A5B58"/></linearGradient>')
    s = []
    # strip box behind
    s.append('<g transform="rotate(8 440 330)"><rect x="402" y="230" width="96" height="190" rx="20" fill="url(#vial)"/><rect x="402" y="230" width="96" height="46" rx="20" fill="#0B4F4C"/><rect x="420" y="288" width="60" height="66" rx="12" fill="#fff" opacity=".94"/>')
    s.append(text(450, 312, "25", 22, "#0F766E", "800"))
    s.append(text(450, 331, "bandelettes", 9.5, "#64748B", "700"))
    s.append(text(450, 372, "MediHome", 10, "#D7F5EF", "700", ls="1"))
    s.append('</g>')
    # device
    s.append('<rect x="160" y="142" width="214" height="330" rx="42" fill="url(#dev)"/>')
    s.append('<rect x="160" y="142" width="214" height="330" rx="42" fill="none" stroke="#fff" stroke-width="3" opacity=".8"/>')
    s.append('<rect x="178" y="166" width="178" height="132" rx="20" fill="url(#lcd)" stroke="#3D6A72" stroke-width="2"/>')
    s.append(text(318, 212, "mmol/L", 12, "#8FD9CE", "700", anchor="end", ls=".6"))
    s.append(text(202, 262, "5.6", 58, "#F3FFFB", "800", anchor="start"))
    s.append('<path d="M306 180 c-5 -8 -18 -3 -18 7 c0 9 18 18 18 18 s18 -9 18 -18 c0 -10 -13 -15 -18 -7z" fill="#F97316" transform="translate(2 4) scale(.85) translate(48 28)"/>')
    # buttons
    s.append('<circle cx="267" cy="348" r="34" fill="#0F766E"/><circle cx="267" cy="348" r="25" fill="none" stroke="#7DD3C7" stroke-width="2.5"/>')
    s.append(text(267, 354, "M", 18, "#fff", "700"))
    s.append('<path d="M188 330 h44 M188 344 h32" stroke="#94A3B8" stroke-width="5" stroke-linecap="round" opacity=".55"/>')
    s.append(text(188, 388, "MediHome", 13, "#64748B", "700", anchor="start", ls="1"))
    # strip slot and strip
    s.append('<rect x="238" y="442" width="58" height="22" rx="8" fill="#0F172A"/>')
    s.append('<rect x="258" y="458" width="18" height="86" rx="5" fill="#F4F7F8" stroke="#C7D5D8" stroke-width="2"/>')
    s.append('<rect x="263" y="500" width="8" height="30" rx="3" fill="#D97706" opacity=".8"/>')
    s.append('<circle cx="268" cy="548" r="10" fill="#DC2626"/><ellipse cx="264" cy="544" rx="3" ry="2" fill="#fff" opacity=".55"/>')
    return g, "".join(s)


def thermometre():
    g = ('<linearGradient id="dev" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#DCE7EA"/><stop offset=".35" stop-color="#FFFFFF"/><stop offset=".72" stop-color="#FFFFFF"/><stop offset="1" stop-color="#CFDDE1"/></linearGradient>'
         '<linearGradient id="lcd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#D7F4EE"/><stop offset="1" stop-color="#AFE1D6"/></linearGradient>')
    s = []
    s.append('<g transform="rotate(24 300 300)">')
    s.append('<rect x="266" y="78" width="68" height="400" rx="34" fill="url(#dev)" stroke="#C3D3D7" stroke-width="2"/>')
    s.append('<rect x="282" y="92" width="12" height="300" rx="6" fill="#fff" opacity=".9"/>')
    s.append('<rect x="279" y="128" width="42" height="82" rx="12" fill="url(#lcd)" stroke="#9CCDC3" stroke-width="2"/>')
    s.append(text(300, 176, "36.8", 22, "#0B3B38", "800"))
    s.append('<circle cx="300" cy="242" r="15" fill="#0F766E"/><circle cx="300" cy="242" r="9" fill="none" stroke="#8AD8CC" stroke-width="2"/>')
    s.append('<rect x="290" y="278" width="20" height="5" rx="2.5" fill="#94A3B8" opacity=".7"/>')
    s.append(text(300, 310, "MediHome", 12, "#64748B", "700", ls="1.2", font=FONT))
    s.append('<path d="M266 420 L266 444 Q266 478 300 478 Q334 478 334 444 L334 420 Z" fill="#0F766E"/>')
    s.append('<rect x="290" y="456" width="20" height="22" rx="10" fill="#13A398"/>')
    s.append('</g>')
    return g, "".join(s)


def oxymetre():
    g = ('<linearGradient id="dev" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#17465A"/><stop offset=".55" stop-color="#0E2E40"/><stop offset="1" stop-color="#081C2A"/></linearGradient>'
         '<linearGradient id="lcd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0B1D2A"/><stop offset="1" stop-color="#05101A"/></linearGradient>'
         '<linearGradient id="gloss" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>')
    s = []
    s.append('<g transform="rotate(-16 300 300)">')
    # lower jaw
    s.append('<rect x="196" y="286" width="208" height="160" rx="62" fill="#0A2433"/>')
    s.append('<rect x="212" y="360" width="176" height="66" rx="33" fill="#123B4E"/>')
    # upper body
    s.append('<rect x="190" y="138" width="220" height="218" rx="72" fill="url(#dev)"/>')
    s.append('<path d="M218 220 Q222 166 280 158 Q244 182 236 226 Q228 262 238 296 Q214 276 218 220Z" fill="url(#gloss)"/>')
    # screen
    s.append('<rect x="232" y="190" width="166" height="114" rx="20" fill="url(#lcd)" stroke="#2B5A70" stroke-width="2"/>')
    s.append(text(315, 252, "98", 55, "#5EF2E0", "800"))
    s.append(text(315, 276, "%SpO₂", 15, "#8FD9F2", "700"))
    s.append(text(315, 294, "72 bpm", 13, "#FBBF24", "700"))
    s.append('<path d="M384 218 v14 M377 225 h14" stroke="#5EF2E0" stroke-width="3" stroke-linecap="round" opacity=".8"/>')
    # button
    s.append('<circle cx="304" cy="332" r="13" fill="#2C6A80"/><circle cx="304" cy="332" r="13" fill="none" stroke="#7FB8C9" stroke-width="2" opacity=".5"/>')
    s.append(text(220, 412, "MediHome", 11, "#8FC6D6", "700", anchor="start", ls="1.2"))
    s.append('</g>')
    # pulse line deco
    s.append('<path d="M54 500 h62 l16 -34 l24 68 l18 -48 l14 14 h62" fill="none" stroke="#0F766E" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" opacity=".22"/>')
    return g, "".join(s)


def nebuliseur():
    g = ('<linearGradient id="dev" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#D8E8EA"/></linearGradient>'
         '<linearGradient id="mask" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E9FBF8"/><stop offset="1" stop-color="#8FD8CE"/></linearGradient>'
         '<linearGradient id="tank" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#14918C"/><stop offset="1" stop-color="#0B5F5B"/></linearGradient>')
    s = []
    # tube
    s.append('<path d="M388 318 C470 300 420 190 476 178" fill="none" stroke="#A9D9DF" stroke-width="11" stroke-linecap="round"/>')
    s.append('<path d="M388 318 C470 300 420 190 476 178" fill="none" stroke="#F3FFFF" stroke-width="3.5" stroke-linecap="round" opacity=".7"/>')
    # mask
    s.append('<g transform="rotate(14 492 176)">')
    s.append('<path d="M458 152 Q496 122 532 154 Q552 190 526 226 Q490 246 456 216 Q440 184 458 152Z" fill="url(#mask)" stroke="#4CA9A0" stroke-width="3"/>')
    s.append('<path d="M478 158 Q496 144 514 158 Q524 180 512 204 Q494 216 476 204 Q464 180 478 158Z" fill="#fff" opacity=".55"/>')
    s.append('<rect x="480" y="232" width="34" height="30" rx="9" fill="#0F766E"/>')
    s.append('<path d="M462 168 Q448 130 420 126 M522 168 Q544 132 572 132" fill="none" stroke="#7EC4BE" stroke-width="5" stroke-linecap="round" opacity=".65"/>')
    s.append('</g>')
    # handle
    s.append('<path d="M176 268 v-34 a54 54 0 0 1 108 0 v34" fill="none" stroke="#B9CDD1" stroke-width="22" stroke-linecap="round"/>')
    s.append('<path d="M176 268 v-34 a54 54 0 0 1 108 0 v34" fill="none" stroke="#E8F2F3" stroke-width="9" stroke-linecap="round"/>')
    # machine
    s.append('<rect x="112" y="270" width="292" height="214" rx="44" fill="url(#dev)"/>')
    s.append('<rect x="128" y="290" width="260" height="174" rx="34" fill="none" stroke="#fff" stroke-width="3" opacity=".8"/>')
    # gauge
    s.append('<circle cx="190" cy="372" r="44" fill="#F7FBFC" stroke="#B8CED2" stroke-width="6"/>')
    s.append('<path d="M158 386 A36 36 0 1 1 224 386" fill="none" stroke="#0F766E" stroke-width="5" stroke-linecap="round"/>')
    for a in range(-150, 151, 30):
        r = math.radians(a - 90)
        s.append(f'<circle cx="{190 + 29*math.cos(r):.1f}" cy="{372 + 29*math.sin(r):.1f}" r="2.4" fill="#64748B"/>')
    s.append('<path d="M190 372 L206 350" stroke="#D97706" stroke-width="5" stroke-linecap="round"/><circle cx="190" cy="372" r="7" fill="#0F172A"/>')
    # panel details
    s.append('<rect x="252" y="326" width="106" height="38" rx="14" fill="#DDF1EF"/>')
    s.append(text(305, 351, "NEBU Compact", 13.5, "#0F766E", "800"))
    s.append('<circle cx="270" cy="396" r="16" fill="#0F766E"/><circle cx="270" cy="396" r="6" fill="#8AD8CC"/>')
    s.append('<rect x="302" y="384" width="66" height="22" rx="11" fill="#E7F3F1" stroke="#C7DFDA" stroke-width="2"/>')
    s.append(text(335, 400, "I / O", 11, "#0F766E", "700", ls="1"))
    # outlet
    s.append('<rect x="396" y="306" width="30" height="24" rx="8" fill="#B9CDD1"/>')
    s.append('<rect x="402" y="311" width="26" height="14" rx="7" fill="#0F766E"/>')
    # medicine cup
    s.append('<path d="M216 484 h54 l-7 56 q-20 8 -40 0z" fill="#DFF5F2" stroke="#8ECBC4" stroke-width="2.5"/>')
    s.append('<path d="M223 506 h40 l-3 27 q-17 6 -34 0z" fill="#0F766E" opacity=".28"/>')
    return g, "".join(s)


def vitc_scene():
    g_tube, tube_s = tube("#F97316", "#C2410C", "#F4B740", ["VITAMINE", "C 1000"], "VitaLine", "#FFFFFF", extra_lines="20 comprimés", pill_bg="#9A3412")
    # orange slice + glass
    g = g_tube + ('<linearGradient id="juice" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FBBF24"/><stop offset="1" stop-color="#F97316"/></linearGradient>'
                  '<linearGradient id="glass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#FFFFFF" stop-opacity=".7"/><stop offset=".5" stop-color="#E0F2FE" stop-opacity=".35"/><stop offset="1" stop-color="#FFFFFF" stop-opacity=".55"/></linearGradient>')
    s = []
    s.append('<g transform="translate(-62 22) scale(.9)">' + tube_s + '</g>')
    # glass
    s.append('<path d="M408 318 h128 l-16 170 q-2 18 -20 18 h-56 q-18 0 -20 -18z" fill="url(#glass)" stroke="#BAE6FD" stroke-width="3"/>')
    s.append('<path d="M420 366 h104 l-10 118 q-1 10 -12 10 h-60 q-11 0 -12 -10z" fill="url(#juice)" opacity=".9"/>')
    for (x, y, r) in [(446, 340, 5), (474, 358, 3.5), (498, 332, 4), (462, 388, 3), (486, 412, 4.5), (448, 430, 3), (506, 444, 3.5), (470, 460, 2.6)]:
        s.append(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#fff" opacity=".6"/>')
    s.append('<rect x="414" y="400" width="10" height="68" rx="5" fill="#fff" opacity=".5"/>')
    # orange slice
    s.append('<g transform="translate(486 506) rotate(-12)">')
    s.append('<circle r="46" fill="#F59E0B"/><circle r="39" fill="#FDE68A"/><circle r="33" fill="#FBBF24"/>')
    for a in range(0, 360, 45):
        ra = math.radians(a)
        x2, y2 = 31 * math.cos(ra), 31 * math.sin(ra)
        s.append(f'<path d="M0 0 L{x2:.1f} {y2:.1f}" stroke="#FEF3C7" stroke-width="3" stroke-linecap="round"/>')
    s.append('<circle r="5" fill="#FEF3C7"/></g>')
    return g, s


def make(name, title, background, defs, content, ground_cfg=(300, 512, 150, 20), rotate=None):
    b = bg(*background)
    body = b + (ground(*ground_cfg) if ground_cfg else "") + f'<g filter="url(#shadow)">{content}</g>'
    svg = svg_doc(defs, body, title)
    (OUT / f"{name}.svg").write_text(svg, encoding="utf-8")
    return len(svg)


made = []

# 1 Gel lavant
g, c = pump_bottle("#2BA79F", "#0F766E", "#0B4F4C", ["GEL LAVANT", "DOUX"], "DermoCare", "200 ml / 6.7 fl oz", accent="#0F766E")
made.append(make("gel-lavant", "Gel lavant doux", ("#EAF8F5", "#D4EFE9", "#B5E3DA", "#C7ECE5", "leaf", "#0F766E"), g, c, (300, 518, 125, 18)))

# 2 Serum physiologique
g, c = serum_box_ampoules()
made.append(make("serum-physiologique", "Sérum physiologique", ("#EDF7FC", "#D8ECF8", "#B9DDF4", "#C9E6F7", "wave", "#1B6FA8"), g, c, (300, 506, 190, 20)))

# 3 Pansements
g, c = pansements_box()
made.append(make("pansements-impermeables", "Pansements imperméables", ("#FBF6EE", "#F4E9D7", "#EAD7B8", "#F1E3CB", "plus", "#0F766E"), g, c, (300, 502, 180, 20)))

# 4 Gel hydroalcoolique
g, c = pump_bottle("#7FD7E8", "#2A9BB8", "#0E7490", ["GEL", "HYDRO-", "ALCOOLIQUE", "70%"], "MediProtect", "100 ml", accent="#0E7490", body_opacity=".92")
made.append(make("gel-hydroalcoolique", "Gel hydroalcoolique 70%", ("#EBF8FC", "#D5EFF9", "#BFE7F7", "#D0EDF9", "ring", "#0E7490"), g, c, (300, 518, 128, 18)))

# 5 Trousse
g, c = first_aid_bag()
made.append(make("trousse-premiers-secours", "Trousse de premiers secours", ("#FDF3F1", "#FBE5E1", "#F8D2CC", "#F9DDD7", "plus", "#D8444B"), g, c, (300, 498, 195, 22)))

# 6 Crème hydratante
g, c = jar("#2AA79F", "#0F766E", "#167F77", "#0B5A54", "24H", "DermoCare", "#0F766E", "HYDRATATION INTENSE")
made.append(make("creme-hydratante", "Crème hydratante", ("#EEF9F7", "#DAF1EC", "#C0E7DF", "#D2EEE8", "dots", "#0F766E"), g, c, (300, 500, 172, 22)))

# 7 Fluide solaire
g, c = tube("#FBBF24", "#D97706", "#F8FAFC", "SPF 50+", "SunSafe", "#FFFFFF", extra_lines="Fluide visage SPF 50", pill_bg="#92400E")
# custom cap white-ish? pass cap white
made.append(make("fluide-solaire-spf50", "Fluide solaire SPF 50+", ("#FFF9EC", "#FEEFCB", "#FDE1A6", "#FFF3D9", "sparkle", "#D97706"), g, c, (300, 516, 132, 18)))

# 8 Gel nettoyant
g, c = tube("#34A88B", "#0F766E", "#134E4A", "PURIFIANT", "DermoCare", "#FFFFFF", extra_lines="Gel nettoyant visage", pill_bg="#134E4A")
made.append(make("gel-nettoyant-purifiant", "Gel nettoyant purifiant", ("#EFF9F3", "#DDF2E4", "#C4E9D0", "#D9F1E0", "leaf", "#0F766E"), g, c, (300, 516, 132, 18)))

# 9 Crème mains
g, c = tube("#F8B59B", "#EE8B6B", "#F8FAFC", ["CRÈME", "MAINS"], "DermoCare", "#7C2D12", extra_lines="Karité • Vitamine E")
made.append(make("creme-mains", "Crème mains nourrissante", ("#FDF5F1", "#FBE8DF", "#F8D6C8", "#FBE4DA", "dots", "#D97706"), g, c, (300, 516, 132, 18)))

# 10 Huile capillaire
g, c = dropper("#E9A23B", "#A85F14", "#0B3B38", ["HUILE", "CAPILLAIRE"], "Naturel Care", "#7C4A12")
made.append(make("huile-capillaire", "Huile capillaire nourrissante", ("#FBF6E9", "#F5E8C9", "#EFD8A6", "#F5E6C8", "leaf", "#A85F14"), g, c, (300, 516, 125, 18)))

# 11 Vitamine C
g, s = vitc_scene()
made.append(make("vitamine-c-1000", "Vitamine C 1000 mg", ("#FFF7E8", "#FFEDC7", "#FFDF9E", "#FFF0D2", "sparkle", "#EA580C"), g, "".join(s), (262, 516, 150, 18)))

# 12 Vitamine D3
g, c = pill_bottle("#F6C445", "#D9930B", "#B36F06", [("VITAMINE", 15), ("D3", 38), ("1000 UI", 17)], "VitaLine", "#B45309", cap_color="#FFFFFF", softgels=[(184, 482, -24, "#FBBF24", "#FEF3C7"), (420, 482, 22, "#F59E0B", "#FEF3C7"), (402, 514, -10, "#FCD34D", "#FFFBEB")])
made.append(make("vitamine-d3", "Vitamine D3 1000 UI", ("#FFFAEB", "#FFF1C8", "#FCE29A", "#FFF4D6", "sparkle", "#D9930B"), g, c, (300, 516, 128, 18)))

# 13 Magnésium B6
g, c = pill_bottle("#2C8FB5", "#155E82", "#0D4563", [("MAGNÉSIUM", 17), ("B6", 34), ("60 gélules", 12)], "VitaLine", "#0E7490", cap_color="#F8FAFC", softgels=[(186, 484, -28, "#38BDF8", "#E0F2FE"), (418, 484, 26, "#60A5FA", "#DBEAFE"), (400, 514, -12, "#F8FAFC", "#FFFFFF")])
made.append(make("magnesium-b6", "Magnésium + Vitamine B6", ("#EEF6FD", "#DCECF9", "#C3DFF4", "#D6E9F8", "wave", "#155E82"), g, c, (300, 516, 128, 18)))

# 14 Fer + acide folique
g, c = pill_bottle("#B34A62", "#7F1D3A", "#5B1129", [("FER +", 20), ("ACIDE", 17), ("FOLIQUE", 17)], "VitaLine", "#9F1239", cap_color="#F8FAFC", softgels=[(186, 484, -24, "#B91C1C", "#FCA5A5"), (420, 484, 22, "#9F1239", "#FDA4AF"), (404, 514, -11, "#F8FAFC", "#FFFFFF")])
made.append(make("fer-acide-folique", "Fer + Acide folique", ("#FBF1F3", "#F7E1E7", "#F0CCD6", "#F6DFE6", "dots", "#9F1239"), g, c, (300, 516, 128, 18)))

# 15 Oméga 3
g, c = pill_bottle("#E5A233", "#A35B0B", "#6B3A06", [("OMÉGA", 20), ("3", 42), ("1000 mg", 15)], "VitaLine", "#92400E", cap_color="#FEF3C7", softgels=[(180, 480, -22, "#F59E0B", "#FEF3C7"), (424, 478, 24, "#FBBF24", "#FFF7D6"), (394, 516, -16, "#FCD34D", "#FFFBEB"), (207, 514, 12, "#D97706", "#FDE68A")])
made.append(make("omega-3", "Oméga 3 1000 mg", ("#FBF5E9", "#F5E6C2", "#EDD39A", "#F5E7C8", "ring", "#A35B0B"), g, c, (300, 516, 130, 18)))

# 16 Tensiomètre
g, c = tensiometre()
made.append(make("tensiometre-electronique", "Tensiomètre électronique", ("#ECF6F6", "#D8ECEC", "#BFE0E1", "#D4EAEB", "mzab", "#0F766E"), g, c, (292, 506, 200, 22)))

# 17 Glucomètre
g, c = glucometre()
made.append(make("glucometre", "Glucomètre", ("#ECF7F6", "#D6EEEC", "#BCE3E0", "#D1EBE9", "plus", "#0F766E"), g, c, (320, 520, 150, 22)))

# 18 Thermomètre
g, c = thermometre()
made.append(make("thermometre-digital", "Thermomètre digital", ("#EEF7FC", "#DAEEFA", "#C0E2F6", "#D4EAF8", "dots", "#0E7490"), g, c, (300, 520, 100, 18)))

# 19 Oxymètre
g, c = oxymetre()
made.append(make("oxymetre-pouls", "Oxymètre de pouls SpO2", ("#EBF7F6", "#D4EFEA", "#B7E5DD", "#CDEEE7", "ring", "#0F766E"), g, c, (300, 492, 150, 22)))

# 20 Nébuliseur
g, c = nebuliseur()
made.append(make("nebuliseur-compact", "Nébuliseur compact", ("#EEF8F8", "#D9F0F0", "#C0E7E8", "#D3EDEE", "wave", "#0F766E"), g, c, (262, 516, 165, 22)))

# Placeholder
placeholder = svg_doc(
    '<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F0FDFA"/><stop offset="1" stop-color="#CCFBF1"/></linearGradient>',
    '<rect width="600" height="600" fill="url(#bg)"/><circle cx="500" cy="100" r="150" fill="#99F6E4" opacity=".5"/><circle cx="300" cy="286" r="112" fill="#fff" opacity=".9"/><path d="M285 226h30v35h35v30h-35v35h-30v-35h-35v-30h35z" fill="#0F766E"/><text x="300" y="464" text-anchor="middle" font-family="Arial" font-size="24" font-weight="700" fill="#0F766E">صيدلية عبد العزيز إبراهيم</text>',
    "Produit"
)
(OUT / "placeholder.svg").write_text(placeholder, encoding="utf-8")
made.append(len(placeholder))

print("Generated", len(made), "SVG files, total", sum(made), "bytes")
