#!/usr/bin/env python3
"""Hämtar SketchUp-lägesbilden (LAGESBILD_HTML och INTERAKTIV_HTML i NSV-SketchUp/src/nsv_status.rb + nsv_qr.js) till docs/lagesbild/lagesbild.html.

Foto med bubblor öppnar den sidan med fotot ur Trimble Connect (docs/lagesbild-host.js ersätter SketchUps callbacks).
Kör igen när lägesbilden i SketchUp har ändrats:  python3 tools/lagesbild_fran_sketchup.py ../NSV-SketchUp
"""
import os, re, sys, textwrap

rot = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "..", "..", "NSV-SketchUp")
rb = open(os.path.join(rot, "src", "nsv_status.rb"), encoding="utf-8").read()
m = re.search(r"^  LAGESBILD_HTML = <<~'HTML'\.freeze\n(.*?)^  HTML$", rb, re.S | re.M)
if not m:
    sys.exit("Hittade inte LAGESBILD_HTML i nsv_status.rb")
html = textwrap.dedent(m.group(1))
qr = open(os.path.join(rot, "src", "nsv_qr.js"), encoding="utf-8").read()
ver = re.search(r"VERSION = '([^']+)'", rb)
# Värden fylls i av docs/lagesbild-host.js: __DATA__ (data), __BW__ (bildbredd), <!--VARD--> (ersätter sketchup.*)
html = html.replace("<script>", "<!--VARD--><script>" + qr + "</script><script>", 1)
huvud = "<!-- Genererad av tools/lagesbild_fran_sketchup.py från NSV-SketchUp (nsv_status.rb VERSION %s). Ändra i SketchUp-tillägget och kör om skriptet. -->\n" % (ver.group(1) if ver else "?")
ut = os.path.join(os.path.dirname(__file__), "..", "docs", "lagesbild", "lagesbild.html")
open(ut, "w", encoding="utf-8").write(html.replace("<head>", "<head>" + huvud, 1))
print("Skrev", os.path.normpath(ut), len(html), "tecken")
# Interaktiv HTML (sparas från lägesbilden): __VYER__ fylls i av lagesbild-host.js
m2 = re.search(r"^  INTERAKTIV_HTML = <<~'HTML'\.freeze\n(.*?)^  HTML$", rb, re.S | re.M)
if not m2:
    sys.exit("Hittade inte INTERAKTIV_HTML i nsv_status.rb")
ih = textwrap.dedent(m2.group(1))
ut2 = os.path.join(os.path.dirname(__file__), "..", "docs", "lagesbild", "interaktiv.html")
open(ut2, "w", encoding="utf-8").write(ih)
print("Skrev", os.path.normpath(ut2), len(ih), "tecken")
