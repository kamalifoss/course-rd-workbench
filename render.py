"""Local browser PDF export and optional editable presentation export."""
import argparse
import base64
import io
import json
from pathlib import Path

from playwright.sync_api import sync_playwright


def create_presentation(source, output):
    from PIL import Image
    from pptx import Presentation
    from pptx.dml.color import RGBColor
    from pptx.enum.shapes import MSO_AUTO_SHAPE_TYPE
    from pptx.enum.text import MSO_AUTO_SIZE
    from pptx.oxml.xmlchemy import OxmlElement
    from pptx.util import Inches, Pt

    palette = {
        'studio': ('F7F4E9', '172C23', '416545', 'E5ECDA', '183D2D', 'FAF7E9', 'D2E4BD', '385242'),
        'lecture': ('F6F2E8', '172B46', '314F76', 'E1E8EF', '172A47', 'FAF5E8', 'CFD9EB', '364A64'),
        'lab': ('232322', 'FFF4DF', 'FFCF78', '3C3427', '171715', 'FFF4DF', 'FFCF78', '4A3C27'),
    }
    data = json.loads(Path(source).read_text())
    bg, ink, accent, soft, cover, oncover, cover_accent, coversoft = palette[data['theme']]
    presentation = Presentation()
    presentation.slide_width, presentation.slide_height = Inches(13.333333), Inches(7.5)

    def color(value):
        return RGBColor.from_string(value)

    def text(slide, value, x, y, w, h, size, fill, bold=False):
        box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
        frame = box.text_frame
        frame.word_wrap = True
        frame.auto_size = MSO_AUTO_SIZE.TEXT_TO_FIT_SHAPE
        frame.margin_left = frame.margin_right = frame.margin_top = frame.margin_bottom = 0
        for i, line in enumerate(value.split('\n')):
            p = frame.add_paragraph() if i else frame.paragraphs[0]
            p.space_after = Pt(8)
            run = p.add_run()
            run.text = line
            run.font.name = 'Microsoft YaHei'
            run.font.size = Pt(size)
            run.font.bold = bold
            run.font.color.rgb = color(fill)
            props = run._r.get_or_add_rPr()
            for kind in ('ea', 'cs'):
                family = OxmlElement('a:' + kind)
                family.set('typeface', 'Microsoft YaHei')
                props.append(family)

    for index, item in enumerate(data['slides'], 1):
        slide = presentation.slides.add_slide(presentation.slide_layouts[6])
        dark = item['kind'] in ('title', 'recap')
        base, main, tint, panel = (cover, oncover, cover_accent, coversoft) if dark else (bg, ink, accent, soft)
        slide.background.fill.solid()
        slide.background.fill.fore_color.rgb = color(base)
        label = {'title': '虚构验收示例' if data.get('example') else '', 'activity': '现场练习',
                 'case': '课堂案例', 'recap': '课末收束'}.get(item['kind'])
        if label:
            text(slide, label, .85, .43, 6, .37, 14, tint, True)
        title_y = 1.1 if item['kind'] == 'title' else .93
        text(slide, item['title'], .85, title_y, 11.6, 1.12, 43 if item['kind'] == 'title' else 34, main, True)
        text(slide, item['subtitle'], .85, title_y + 1.16, 11.6, .92, 20, tint)
        picture = data['pictures'].get(item['image'])
        has_visual = picture or item['nodes']
        text(slide, '\n'.join('• ' + p for p in item['points']), .85, 3.2, 6.0 if has_visual else 11.5, 3.28, 20, main)
        if picture:
            raw = io.BytesIO(base64.b64decode(picture['data'].split(',', 1)[1]))
            with Image.open(raw) as img:
                width, height = img.size
                scale = min(4.7 / width, 3.3 / height)
                width, height = width * scale, height * scale
                png = io.BytesIO()
                img.convert('RGBA').save(png, format='PNG')
                png.seek(0)
            slide.shapes.add_picture(png, Inches(7.4 + (4.7 - width) / 2), Inches(3.2 + (3.3 - height) / 2),
                                     Inches(width), Inches(height))
        else:
            for i, node in enumerate(item['nodes']):
                y = 3.22 + i * .62
                shape = slide.shapes.add_shape(MSO_AUTO_SHAPE_TYPE.ROUNDED_RECTANGLE, Inches(7.4), Inches(y), Inches(4.7), Inches(.53))
                shape.fill.solid()
                shape.fill.fore_color.rgb = color(panel)
                shape.line.fill.background()
                shape._element.spPr.append(OxmlElement('a:effectLst'))
                text(slide, node, 7.59, y + .085, 4.26, .38, 16, main)
        text(slide, data['title'], .85, 6.93, 9.8, .3, 11, tint)
        text(slide, f'{index} / {len(data["slides"])}', 11.65, 6.93, 1.0, .3, 11, tint)
    presentation.save(output)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--chrome')
    parser.add_argument('--kind', required=True, choices=['outline', 'deck'])
    parser.add_argument('--input', required=True)
    parser.add_argument('--out', required=True)
    parser.add_argument('--inspect', action='store_true')
    parser.add_argument('--pptx')
    args = parser.parse_args()
    issues = []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=args.chrome, headless=True,
                                             args=['--disable-background-networking', '--no-first-run'])
        page = browser.new_page(viewport={'width': 1280, 'height': 800})
        page.route('**/*', lambda route: route.continue_() if route.request.url.startswith(('file:', 'data:')) else route.abort())
        page.goto(Path(args.input).resolve().as_uri())
        page.emulate_media(media='print')
        page.evaluate('document.fonts.ready')
        issues = page.evaluate("""() => [...document.querySelectorAll('.slide')].flatMap(slide => {
          const number=slide.dataset.slide, content=slide.querySelector('.slide-content');
          const limit=content.querySelector('footer').getBoundingClientRect().top;
          const bounds=[...content.querySelectorAll('ul,figure,.diagram,h1,.slide-lead')].map(el=>el.getBoundingClientRect());
          const bad=new Set();
          if(bounds.some(r=>r.bottom>limit+2 || r.right>slide.getBoundingClientRect().right+2) || content.scrollHeight>slide.clientHeight+2) {
            bad.add('第 '+number+' 页内容越界，请缩短文字或减少图示节点。');
          }
          if([...slide.querySelectorAll('img')].some(img=>!img.complete || !img.naturalWidth)) bad.add('第 '+number+' 页图片无法读取。');
          return [...bad];
        })""")
        if not args.inspect and not issues:
            output = Path(args.out) / 'output.pdf'
            options = {'width': '13.333333in', 'height': '7.5in'} if args.kind == 'deck' else {
                'format': 'A4', 'margin': {key: '11mm' for key in ('top','bottom','left','right')}}
            page.pdf(path=str(output), print_background=True, **options)
        browser.close()
    if args.pptx and not issues:
        create_presentation(args.pptx, Path(args.out) / 'output.pptx')
    print(json.dumps({'issues': issues}, ensure_ascii=False))


if __name__ == '__main__':
    main()
