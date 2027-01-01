# __NAME__: a starter character, a painted wooden puppet. Replace the shapes with
# your own drawing; keep the part and joint names (morshed.biped lists them) and
# every ready-made motion works.
#
#   python3 draw.py              write __NAME__.rig.json (then: morshed build, morshed check)
#                                (morshed build writes the animated SVG; --rive also
#                                exports the optional Rive fallback .riv)
#   python3 draw.py --preview    also preview-<view>.png for each view
#   python3 draw.py --parts      also parts/ for the editor (morshed editor)
#
# Coordinates are stage pixels on a 1024 x 1024 canvas, y down, soles on y 1007.
# The legs hang under the robe and always show below its hem. Put a reference
# image per view beside this file (reference-<view>.png; Generate makes them) to
# see it next to the drawing in previews.
import math, os, random, sys

# The views this character is drawn in, in order (the project's views:
# morshed.project.json "views.drawn"): (name, kind), kind one of front,
# quarter, back (drawn with the front's parts) or side (the side's parts).
# The first front-like view has the plain part names; another one starts as a
# copy of the front drawing with its name as a prefix: redraw it from its
# reference (reference-<name>.png).
VIEWS = __VIEWS__
STRINGS = False  # True: a puppet's strings, on the hat, hands and feet

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '__KIT_PYTHON__'))  # morshed, if not pip-installed
from morshed import Character, Part  # noqa: E402
from morshed.vec import ellipse, fill, line, poly_d, sample, set_style  # noqa: E402
from morshed.wood import dab, flat, mix, strokes, wood  # noqa: E402
from shapely.geometry import LineString, Polygon  # noqa: E402

RED, MAROON, HAT = '#D9170F', '#7E1220', '#961624'
SKIN, NOSE, INNER = '#2B211B', '#75401F', '#6B3A20'
CREAM, BROW, LIP = '#F4E0C6', '#B99A86', '#D9553F'
EDGE = '#3A1C10'
set_style(ink=EDGE, line=2.2)
CX = 504.5
mx = lambda x: 2 * CX - x


# ---- head, front -----------------------------------------------------------------
FACE = ('M383 236 C381 262 384 285 387 305 C390 340 396 358 404 376 C420 412 446 444 466 460 '
        'C488 474 521 474 543 460 C563 444 589 412 605 376 C613 358 619 340 622 305 C625 285 628 262 628 236 '
        'C590 190 420 190 383 236 Z')
HATD = ('M382 243 C377 215 376 170 378 130 C378 108 379 100 382 88 C388 66 410 58 440 52 C480 45 535 45 570 52 '
        'C600 58 620 66 625 88 C628 102 629 115 629 130 C632 170 632 215 628 239 C600 212 555 202 510 202 C455 202 412 218 382 243 Z')
EAR = 'M400 297 C372 290 346 302 346 330 C346 356 366 369 388 368 L410 366 L412 300 Z'


def flip(d):
    out, i = [], 0
    for t in d.split():
        cmd = t[0] if t[0].isalpha() else ''
        if t == 'Z': out.append(t); i = 0; continue
        if cmd: i = 0; t = t[1:]
        out.append(cmd + (f'{mx(float(t)):.1f}' if i % 2 == 0 else t)); i += 1
    return ' '.join(out)


def eye(x, y, r=31.5):
    return wood(ellipse(x, y, r, r), CREAM, int(x), wear=.15, grain=.7, rim='#D9B48C', rings=True, soft=.6, outline=1.6)


def pupil(x, y, r=18):
    return [flat(ellipse(x, y, r, r), '#160F0B'), flat(ellipse(x - 5, y - 5, r * .5, r * .5), '#3A2C22', .5), flat(ellipse(x + 6.5, y - 8, 4.2, 4.2), CREAM)]


H = {
    'ear-l': wood(EAR, SKIN, 3, wear=.7, rim='#9A5F30', rings=True, soft=.7) + dab(ellipse(384, 331, 21, 19), INNER, 4, 60),
    'ear-r': wood(flip(EAR), SKIN, 5, wear=.7, rim='#9A5F30', rings=True, soft=.7) + dab(ellipse(mx(384), 331, 21, 19), INNER, 6, 60),
    'head': wood(FACE, SKIN, 8, wear=.55, grain=1.2, rim='#8A5429', rings=True, soft=.75),
    'hat': wood(HATD, HAT, 12, -6, 3, 1.15, 1.3),
    'eyes': eye(437, 308) + eye(578, 298),
    'pupils': pupil(446, 306) + pupil(587, 293),
    'brow-l': [line('M423 247 Q433 239 447 239', 10.5, BROW)],
    'brow-r': [line('M564 232 Q577 232 587 240', 10.5, BROW)],
    'nose': wood('M508 292 C528 292 545 332 545 360 C545 383 528 395 507 395 C487 395 470 380 470 356 C470 330 488 292 508 292 Z', NOSE, 21, wear=.35, grain=1.3, rim='#A8652F', rings=True, outline=2.4),
    'smile': [line('M505 420 C530 422 552 410 565 392', 10.5, LIP)],
    'flat': [line('M500 418 Q528 414 556 416', 10.5, LIP)],
    'wavy': [line('M494 418 Q506 408 518 417 Q530 426 542 416 Q552 408 562 414', 9.5, LIP)],
    'o': [fill(ellipse(528, 421, 15, 17), '#120A08', True, 7, LIP)],
    'pant': [fill('M494 410 Q528 420 562 404 Q560 446 530 447 Q500 446 494 410 Z', '#120A08', True, 7, LIP), flat('M512 437 Q528 424 548 434 Q540 443 530 443 Q520 443 512 437 Z', '#B5402F')],
}

# ---- body, front ------------------------------------------------------------------
def flower(x, y, seed, r=23, turn=0, clip=None):
    """A painted flower: five petals round a red middle."""
    rr, out, petals = random.Random(seed), [], []
    for i in range(5):
        a = math.radians(-90 + turn + i * 72 + rr.uniform(-4, 4)); px, py = x + r * .56 * math.cos(a), y + r * .56 * math.sin(a)
        c, s, rx, ry = math.cos(a), math.sin(a), r * .47, r * .41
        petals.append(Polygon([(px + rx * math.cos(t) * c - ry * math.sin(t) * s, py + rx * math.cos(t) * s + ry * math.sin(t) * c) for t in (k * math.pi / 9 for k in range(18))]))
    cut = lambda g: g.intersection(clip) if clip is not None else g
    for g in petals: out.append(flat(poly_d(cut(g)), CREAM))
    ribs = []
    for i, g in enumerate(petals):
        a = math.atan2(g.centroid.y - y, g.centroid.x - x)
        q = cut(LineString([(x + r * .3 * math.cos(a), y + r * .3 * math.sin(a)), (x + r * .8 * math.cos(a + .12), y + r * .8 * math.sin(a + .12))]))
        if q.geom_type == 'LineString' and q.length > 2: ribs.append(q)
    return out + [strokes(ribs, '#C99E77', 1.2, .55), flat(ellipse(x, y, r * .235, r * .235), RED)]


ROBE = ('M452 508 L557 508 C574 560 598 640 612 700 C630 775 648 835 660 886 C663 900 655 904 646 907 '
        'C600 920 552 922 504.5 922 C457 922 409 920 363 907 C354 904 346 900 349 886 C361 835 379 775 397 700 C411 640 435 560 452 508 Z')
COLLAR = 'M462 459 C500 470 512 470 547 459 C556 460 560 464 560 472 L560 519 C525 522 485 522 455 519 L455 472 C455 464 457 460 462 459 Z'
VEST = ('M456 510 C470 518 479 542 482 562 C486 600 483 660 477 694 C474 716 468 727 452 728 L396 726 C382 725 376 718 379 706 '
        'C388 672 404 630 412 600 C421 570 425 545 428 526 C436 518 446 513 456 510 Z')
SLEEVE = 'M456 508 C436 512 420 522 404 536 C380 556 352 592 332 622 C327 632 330 637 337 641 L374 671 C381 674 386 670 389 663 L436 590 C452 560 470 530 456 508 Z'
HAND = 'M346 640 C318 638 292 662 290 690 C289 712 306 722 324 720 C346 716 361 698 368 672 L374 650 Z'
B = {
    'robe': wood(ROBE, RED, 31, -4, 3, 1.05, .8, soft=.8)
            + [x for i, (a, b) in enumerate([(511, 562), (502, 653), (512, 734), (427, 772), (584, 774), (500, 811), (407, 852), (600, 851), (507, 885)]) for x in flower(a, b, 40 + i, 24, i * 7 % 13 - 6)],
    'collar': wood(COLLAR, RED, 32, 0, 1, .8, 1, soft=.8) + flower(519, 494, 50, 23, 3),
    'vest-l': wood(VEST, MAROON, 33, 96, 3, 1.1, 1.5),
    'vest-r': wood(flip(VEST), MAROON, 34, 84, -3, 1.1, 1.5),
    'sleeve-l': wood(SLEEVE, RED, 35, -48, 2, 1.1, 1, soft=.8) + flower(396, 598, 51, 24, 4),
    'sleeve-r': wood(flip(SLEEVE), RED, 36, 48, 2, 1.1, 1, soft=.8) + flower(619, 598, 52, 24, -4),
    'hand-l': wood(HAND, SKIN, 37, wear=.8, rim='#9A5F30', rings=True, soft=.75),
    'hand-r': wood(flip(HAND), SKIN, 38, wear=.8, rim='#9A5F30', rings=True, soft=.75),
}


# ---- legs and curly slippers ---------------------------------------------------------
# From the front the toe comes at us and rises: its roll shows end-on, as a
# short bar. The curl itself is only seen from the side.
def leg_front(x, seed):
    """(thigh, shin): the thigh stays under the robe, the shin shows below it."""
    return (wood(f'M{x - 27} 850 L{x + 27} 850 L{x + 27} 925 L{x - 27} 925 Z', MAROON, seed, 90, 1, .8, 1),
            wood(f'M{x - 27} 895 L{x + 27} 895 L{x + 27} 968 L{x - 27} 968 Z', MAROON, seed + 1, 90, 1, .9, 1.2))


def shoe_front(x, seed):
    X = lambda v: f'{x + v:.1f}'
    body = (f'M{X(-49)} 996 C{X(-53)} 968 {X(-40)} 949 {X(-14)} 947 L{X(14)} 947 C{X(40)} 949 {X(53)} 968 {X(49)} 996 '
            f'Q{X(48)} 1007 {X(37)} 1007 L{X(-37)} 1007 Q{X(-48)} 1007 {X(-49)} 996 Z')
    neck = f'M{X(-27)} 975 C{X(-20)} 966 {X(-10)} 958 {X(-8)} 942 L{X(8)} 942 C{X(10)} 958 {X(20)} 966 {X(27)} 975 C{X(12)} 984 {X(-12)} 984 {X(-27)} 975 Z'
    roll = f'M{X(-8)} 932 L{X(8)} 932 C{X(16)} 932 {X(16)} 947 {X(8)} 947 L{X(-8)} 947 C{X(-16)} 947 {X(-16)} 932 {X(-8)} 932 Z'
    lit = mix(MAROON, '#D0434B', .3)
    return (wood(body, MAROON, seed, 0, -7, 1.25, 1.2)
            + [flat(neck, lit, .75), line(f'M{X(-27)} 975 C{X(-20)} 966 {X(-10)} 958 {X(-8)} 947', 1.8, '#3E0A10'),
               line(f'M{X(27)} 975 C{X(20)} 966 {X(10)} 958 {X(8)} 947', 1.8, '#3E0A10'), line(f'M{X(-2)} 951 L{X(-3)} 972', 2.6, mix(MAROON, '#FF9C8C', .4)).replace('/>', ' opacity="0.45"/>')]
            + wood(roll, mix(MAROON, '#C23340', .35), seed + 1, 0, 0, .35, .6, outline=2) + [line(f'M{X(-6)} 937 L{X(4)} 937', 2, '#F0A08C').replace('/>', ' opacity="0.45"/>')])


XL, XR = 446.5, 562.5
B['thigh-l'], B['shin-l'] = leg_front(XL, 61); B['thigh-r'], B['shin-r'] = leg_front(XR, 64)
B['foot-l'], B['foot-r'] = shoe_front(XL, 67), shoe_front(XR, 69)

# ---- side view, facing right --------------------------------------------------------
FAR = lambda c: mix(c, '#1A0806', .28)  # far limbs, a shade darker
S_FACE = ('M392 236 C388 275 392 315 408 352 C430 400 466 440 498 460 C520 473 548 470 562 450 '
          'C578 426 594 402 604 374 C616 345 622 300 620 236 C584 192 430 192 392 236 Z')
S_HAT = ('M388 243 C383 215 382 170 384 130 C385 108 386 98 390 86 C398 66 418 58 446 52 C482 45 530 45 562 52 '
         'C592 58 610 66 616 86 C620 100 622 115 622 130 C626 170 627 215 624 241 C592 214 550 205 506 205 C458 205 418 218 388 243 Z')
S_ROBE = ('M466 508 L548 508 C562 580 584 720 602 886 C604 900 598 905 588 908 C540 922 468 922 420 908 C410 905 404 900 406 886 C424 720 448 580 466 508 Z')
S_COLLAR = 'M470 447 C500 462 520 462 548 447 C554 450 557 457 557 465 L556 517 C526 522 492 522 463 519 L463 465 C463 456 465 450 470 447 Z'
S_VEST = 'M470 510 L528 511 C546 560 553 640 557 702 C558 718 551 727 537 728 L436 727 C422 726 417 717 419 704 C434 620 452 560 470 510 Z'
S_SLEEVE = 'M476 528 C482 506 530 506 536 528 C546 560 553 600 557 632 C558 641 552 645 545 645 L470 645 C462 645 457 641 458 632 C462 600 468 560 476 528 Z'
S_HAND = 'M488 622 L528 622 C538 640 549 662 547 684 C545 706 528 718 510 718 C490 718 473 706 471 684 C469 662 478 640 488 622 Z'


def curl_shoe(x, color, seed):
    """The slipper from the side: a flat sole and the toe's full curl."""
    X = lambda v: f'{x + v:.1f}'
    d = (f'M{X(-35)} 994 C{X(-40)} 968 {X(-32)} 950 {X(-16)} 949 L{X(17)} 949 C{X(24)} 963 {X(40)} 972 {X(57)} 970 '
         f'C{X(72)} 968 {X(79)} 959 {X(74)} 952 C{X(70)} 947 {X(63)} 954 {X(59)} 949 C{X(55)} 940 {X(69)} 930 {X(83)} 934 '
         f'C{X(103)} 941 {X(108)} 964 {X(99)} 982 C{X(90)} 1001 {X(68)} 1007 {X(48)} 1007 L{X(-24)} 1007 C{X(-32)} 1007 {X(-34)} 1002 {X(-35)} 994 Z')
    return wood(d, color, seed, 6, -6, 1.1, 1.3)


def leg_side(x, color, seed):
    return (wood(f'M{x - 23} 850 L{x + 23} 850 L{x + 23} 925 L{x - 23} 925 Z', color, seed, 90, 1, .8, 1),
            wood(f'M{x - 23} 895 L{x + 23} 895 L{x + 23} 966 L{x - 23} 966 Z', color, seed + 1, 90, 1, .9, 1.2))


SN, SF, AF = 500, 474, 20  # near leg, far leg, how far the far arm sits ahead
_shift = lambda d, dx: ' '.join(_moved(d, dx))


def _moved(d, dx):
    i = 0
    for t in d.split():
        c = t[0] if t[0].isalpha() else ''
        if t == 'Z': yield t; continue
        if c: i = 0; t = t[1:]
        yield c + (f'{float(t) + dx:.1f}' if i % 2 == 0 else t); i += 1


E = {
    'robe': wood(S_ROBE, RED, 81, -4, 3, 1.05, .8, soft=.8)
            + [x for i, (a, b) in enumerate([(575, 772), (526, 760), (462, 776), (552, 832), (495, 828), (440, 852), (570, 886), (508, 884)]) for x in flower(a, b, 90 + i, 23, i * 5 % 11 - 5, clip=Polygon(sample(S_ROBE)[0]).buffer(-4))],
    'collar': wood(S_COLLAR, RED, 82, 0, 1, .8, 1, soft=.8) + flower(526, 493, 99, 22, 3),
    'vest': wood(S_VEST, MAROON, 83, 92, 2, 1.1, 1.5),
    'sleeve-n': wood(S_SLEEVE, RED, 84, 86, 2, 1.1, 1, soft=.8) + flower(507, 592, 100, 24, 4),
    'hand-n': wood(S_HAND, SKIN, 85, wear=.8, rim='#9A5F30', rings=True, soft=.75),
    'sleeve-f': wood(_shift(S_SLEEVE, AF), FAR(RED), 86, 86, 2, 1.1, 1, soft=.8),
    'hand-f': wood(_shift(S_HAND, AF), FAR(SKIN), 87, wear=.8, rim='#7D4B26', rings=True, soft=.75),
    'ear': wood(ellipse(446, 332, 35, 37), SKIN, 88, wear=.8, rim='#9A5F30', rings=True, soft=.7) + dab(ellipse(450, 332, 19, 20), INNER, 89, 60),
    'head': wood(S_FACE, SKIN, 90, wear=.55, grain=1.2, rim='#8A5429', rings=True, soft=.75),
    'hat': wood(S_HAT, HAT, 91, -6, 3, 1.15, 1.3),
    'eye': eye(560, 302, 30),
    'pupil': pupil(571, 300, 17),
    'brow': [line('M538 240 Q552 231 568 236', 10.5, BROW)],
    'nose': wood('M590 312 C612 304 646 332 652 356 C656 378 636 391 612 388 C592 385 577 370 577 350 C577 334 581 318 590 312 Z', NOSE, 92, wear=.35, grain=1.3, rim='#A8652F', rings=True, outline=2.4),
    'smile': [line('M589 409 C574 425 545 426 529 402', 10.5, LIP)],
    'flat': [line('M589 412 Q562 418 535 413', 10.5, LIP)],
    'open': [fill('M590 400 C566 396 545 406 547 421 C550 436 570 438 581 427 Z', '#120A08', True, 7, LIP)],
}
E['thigh-n'], E['shin-n'] = leg_side(SN, MAROON, 101); E['thigh-f'], E['shin-f'] = leg_side(SF, FAR(MAROON), 104)
E['foot-n'], E['foot-f'] = curl_shoe(SN, MAROON, 107), curl_shoe(SF, FAR(MAROON), 108)


# ---- the strings ---------------------------------------------------------------------
def string(name, x, y, lean=0):
    """A string tied at (x, y), running up out of the picture. lean: how far
    its top sits to the side. It turns at the knot, so it can stay upright."""
    if not STRINGS: return []
    d = f'M{x} {y} L{x + lean} {y - 1250}'
    return Part(name, (x, y), [line(d, 7, '#2E0C12'), line(d, 4, '#8E3A44'), fill(ellipse(x, y, 5.5, 5), '#8E3A44', True, 1.6, '#2E0C12')])


# ---- the rig -------------------------------------------------------------------------
# The usual two-legged part names, so every ready-made motion works. The legs
# are drawn before the robe, so they come out from under its hem.
def front(pre=''):
    # pre: a view's own part names (the back view's back_head).
    P = lambda name, *a, **k: Part(pre + name, *a, **k)
    arm = lambda s, l, sh, wr, knot: P(f'arm{s}', sh, [P(f'fore{s}', wr, [string(f'{pre}string-hand-{l}', *knot), B[f'hand-{l}']]), B[f'sleeve-{l}']])
    leg = lambda s, l, x, knot, lean: P(f'leg{s}', (x, 862), [B[f'thigh-{l}'], P(f'shin{s}', (x, 910), [B[f'shin-{l}'], P(f'foot{s}', (x, 958), [string(f'{pre}string-foot-{l}', *knot, lean), B[f'foot-{l}']])])])
    mouth = lambda n, k: P(n, (532, 414), H[k], opacity=1 if k == 'smile' else 0)
    head = P('head', (CX, 466), [
        string(f'{pre}string-hat-l', 430, 62), string(f'{pre}string-hat-r', mx(430), 62),
        P('earL', (392, 330), H['ear-l']), P('earR', (mx(392), 330), H['ear-r']), H['head'],
        P('eyes', (507, 303), [H['eyes'], P('pupils', (516, 300), H['pupils'])]),
        P('browL', (435, 243), H['brow-l']), P('browR', (576, 236), H['brow-r']),
        [mouth(n, k) for n, k in (('mSmile', 'smile'), ('mFlat', 'flat'), ('mWavy', 'wavy'), ('mOpen', 'o'), ('mPant', 'pant'))],
        P('nose', (507, 350), H['nose']), P('hat', (CX, 215), H['hat'])])
    return P('rig', (CX, 1007), [
        leg('L', 'l', XL, (404, 966), -58), leg('R', 'r', XR, (605, 966), 58),
        P('torso', (CX, 890), [B['robe'], arm('L', 'l', (440, 540), (354, 652), (326, 652)), arm('R', 'r', (mx(440), 540), (mx(354), 652), (mx(326), 652)),
                                  P('vest', (CX, 520), B['vest-l'] + B['vest-r']), B['collar'], head])])


def side():
    arm = lambda s, l, dx: Part(f'sArm{s}', (506 + dx, 538), [Part(f'sFore{s}', (508 + dx, 636), [string(f's-string-hand-{l}', 509 + dx, 700, 70 if l == 'n' else 150), E[f'hand-{l}']]), E[f'sleeve-{l}']])
    leg = lambda s, l, x, lean: Part(f'sLeg{s}', (x, 862), [E[f'thigh-{l}'], Part(f'sShin{s}', (x, 910), [E[f'shin-{l}'], Part(f'sFoot{s}', (x, 958), [string(f's-string-foot-{l}', x + 92, 940, lean), E[f'foot-{l}']])])])
    mouth = lambda n, k: Part(n, (558, 414), E[k], opacity=1 if k == 'smile' else 0)
    head = Part('sHead', (508, 466), [
        string('s-string-hat-l', 440, 62), string('s-string-hat-r', 566, 62), E['head'], Part('sEar', (452, 332), E['ear']),
        Part('sEyes', (560, 302), [E['eye'], Part('sPupil', (571, 300), E['pupil'])]), Part('sBrow', (553, 236), E['brow']),
        [mouth(n, k) for n, k in (('smSmile', 'smile'), ('smFlat', 'flat'), ('smOpen', 'open'))],
        Part('sNose', (598, 350), E['nose']), Part('sHat', (506, 218), E['hat'])])
    return Part('sRig', (CX, 1007), [
        leg('F', 'f', SF, 60), leg('N', 'n', SN, 40),
        Part('sTorso', (505, 890), [arm('F', 'f', AF), E['robe'], E['vest'], E['collar'], head, arm('N', 'n', 0)])])


ch = Character('__NAME__', box=(100, 120), scale=112 / 960, feet=(50, 116), stage=(1024, 1024))
MOUTHS = {'smile': ['mSmile'], 'flat': ['mFlat'], 'wavy': ['mWavy'], 'open': ['mOpen'], 'pant': ['mPant']}
mouths, plain = {k: [] for k in MOUTHS}, False
for name, kind in VIEWS:
    if kind == 'side':
        root = side()
        for k in ('smile', 'flat', 'open'): mouths[k].append('sm' + k.capitalize())
    else:
        pre = f'{name}_' if plain else ''
        plain = True
        root = front(pre)
        for k, l in MOUTHS.items(): mouths[k] += [pre + n for n in l]
    ch.view(name, root, feet=(CX, 1007), reference=f'reference-{name}.png')
ch.group('mouth', mouths)
ch.run()
