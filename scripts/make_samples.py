"""Builds the sample files. Every number is invented. Needs: pip install python-pptx xlsxwriter python-docx"""
import io, os, re, zipfile
from datetime import datetime
import xlsxwriter
from docx import Document
from pptx import Presentation
from pptx.chart.data import BubbleChartData, CategoryChartData
from pptx.enum.chart import XL_CHART_TYPE as T, XL_LEGEND_POSITION
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'samples')
os.makedirs(OUT, exist_ok=True)
GREEN, ORANGE = RGBColor(0x2f, 0x5d, 0x50), RGBColor(0xf2, 0x6a, 0x1b)

def data(cats, **series):
    d = CategoryChartData(); d.categories = cats
    for name, (vals, fmt) in series.items(): d.add_series(name.replace('_', ' '), vals, fmt)
    return d

def slide(prs, title, kind, d, box=(1, 1.7, 11.3, 5.2), new=True):
    s = prs.slides.add_slide(prs.slide_layouts[5]) if new else prs.slides[-1]
    if new:
        s.shapes.title.text = title
        s.shapes.title.text_frame.paragraphs[0].runs[0].font.size = Pt(30)
    c = s.shapes.add_chart(kind, *(Inches(x) for x in box), d).chart
    c.has_legend = len(c.plots[0].categories) > 0 and (len(list(c.plots[0].series)) > 1 or kind in (T.PIE, T.DOUGHNUT))
    if c.has_legend: c.legend.position = XL_LEGEND_POSITION.BOTTOM; c.legend.include_in_layout = False
    c.font.size = Pt(14)
    return c

def tilt(chart):
    """python-pptx only makes flat pies, so tilt one the way PowerPoint does."""
    from lxml import etree
    C = '{http://schemas.openxmlformats.org/drawingml/2006/chart}'
    pie = chart._chartSpace.find(f'.//{C}pieChart'); pie.tag = f'{C}pie3DChart'
    for n in pie.findall(f'{C}firstSliceAng'): pie.remove(n)
    view = etree.Element(f'{C}view3D')
    for k, v in (('rotX', 30), ('rotY', 0), ('rAngAx', 0)): etree.SubElement(view, C + k).set('val', str(v))
    chart._chartSpace.find(f'.//{C}plotArea').addprevious(view)

def deck():
    prs = Presentation(); prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
    # 1. Nobody touched the axis. PowerPoint cuts it by itself.
    c = slide(prs, 'Old Port has the happiest customers', T.COLUMN_CLUSTERED, data(['Harbour Co', 'Bluewater', 'Old Port'], Satisfaction=([0.91, 0.92, 0.96], '0%')))
    c.has_title = False; c.plots[0].gap_width = 60
    # 2. More than one answer was allowed, so this is not a pie.
    c = slide(prs, 'How customers found us', T.PIE, data(['Instagram', 'Google', 'A friend', 'Newsletter'], Share=([0.52, 0.41, 0.23, 0.12], '0%')))
    c.has_title = False; c.plots[0].has_data_labels = True; c.plots[0].data_labels.show_value = True; tilt(c)
    # 3. Ten years take as much room as one.
    c = slide(prs, 'Visitors are going through the roof', T.LINE_MARKERS, data(['2000', '2010', '2020', '2022', '2023', '2024'], Visitors=([41000, 52000, 63000, 66000, 67500, 69000], '#,##0')))
    c.has_title = False
    # 4. The number on the bar was typed by hand and never updated.
    c = slide(prs, 'Website orders by quarter', T.COLUMN_CLUSTERED, data(['Q1 2026', 'Q2 2026', 'Q3 2026', 'Q4 2026'], Orders=([1240, 1310, 1385, 1402], '#,##0')))
    c.has_title = False; c.value_axis.minimum_scale = 0
    p = c.plots[0]; p.has_data_labels = True; p.data_labels.show_value = True
    p.series[0].points[3].data_label.text_frame.text = '1,920'
    # 5. Nothing wrong here.
    c = slide(prs, 'Where the budget goes', T.BAR_CLUSTERED, data(['Rent', 'Stock', 'Marketing', 'Salaries'], Budget=([48000, 96000, 31000, 182000], '#,##0')))
    c.has_title = False; c.value_axis.minimum_scale = 0
    prs.save(f'{OUT}/quarterly-review.pptx')

def dashboard():
    b = xlsxwriter.Workbook(f'{OUT}/sales-dashboard.xlsx', {'default_date_format': 'd mmm yyyy'})
    b.set_properties({'author': 'Old Port', 'created': datetime(2026, 12, 1)})
    d, s = b.add_worksheet('Dashboard'), b.add_worksheet('Data')
    money, pct = b.add_format({'num_format': '$#,##0'}), b.add_format({'num_format': '0%'})
    s.write_row('A1', ['Region', 'Revenue']); rows = [('Dubai', 420000), ('Sharjah', 185000), ('Abu Dhabi', 260000), ('Ajman', 74000)]
    for i, (k, v) in enumerate(rows): s.write(i + 1, 0, k); s.write(i + 1, 1, v, money)
    s.write('A6', 'Total'); s.write_formula('B6', '=SUM(B2:B5)', money, sum(v for _, v in rows))
    s.write_row('D1', ['Month', 'Orders', 'Returns']); months = ['Jan 2026', 'Feb 2026', 'Mar 2026', 'Apr 2026', 'May 2026', 'Jun 2026']
    for i, (o, r) in enumerate(zip([820, 860, 910, 990, 1040, 1120], [61, 64, 66, 71, 73, 80])): s.write_row(i + 1, 3, [months[i], o, r])
    s.write_row('H1', ['Year', 'Profit'])
    for i, (y, v) in enumerate([('2025', 310000), ('2024', 268000), ('2023', 231000), ('2022', 190000)]): s.write(i + 1, 7, y); s.write(i + 1, 8, v, money)
    s.write_row('K1', ['Channel', 'Conversion'])
    for i, (k, v) in enumerate([('Email', .034), ('Search', .029), ('Social', .031)]): s.write(i + 1, 10, k); s.write(i + 1, 11, v, b.add_format({'num_format': '0.0%'}))
    d.hide_gridlines(2)
    def add(kind, title, cat, vals, at, **o):
        c = b.add_chart(kind)
        for n, v in vals: c.add_series({'name': n, 'categories': cat, 'values': v, **o.get('series', {})})
        c.set_title({'name': title}); c.set_size({'width': 560, 'height': 320})
        if 'y' in o: c.set_y_axis(o['y'])
        if 'x' in o: c.set_x_axis(o['x'])
        d.insert_chart(at, c); return c
    add({'type': 'pie'}, 'Revenue by region', '=Data!$A$2:$A$6', [('=Data!$B$1', '=Data!$B$2:$B$6')], 'B2', series={'data_labels': {'percentage': True}})
    add({'type': 'line', 'subtype': 'stacked'}, 'Orders and returns', '=Data!$D$2:$D$7', [('=Data!$E$1', '=Data!$E$2:$E$7'), ('=Data!$F$1', '=Data!$F$2:$F$7')], 'K2')
    add({'type': 'column'}, 'Profit per year', '=Data!$H$2:$H$5', [('=Data!$I$1', '=Data!$I$2:$I$5')], 'B19', y={'min': 150000})
    add({'type': 'bar'}, 'Conversion by channel', '=Data!$K$2:$K$4', [('=Data!$L$1', '=Data!$L$2:$L$4')], 'K19', x={'min': 0})
    b.close()

def report():
    """python-docx cannot make charts, so two are borrowed from PowerPoint and put into the document by hand."""
    prs = Presentation()
    d = BubbleChartData(); s = d.add_series('Offices')
    for x, y, z in [(1, 3, 10), (2, 5, 20), (3, 4, 40)]: s.add_data_point(x, y, z)
    c = slide(prs, 'x', T.BUBBLE, d); c.has_title = False
    b = c.plots[0]._element; e = b.makeelement(b.tag.split('}')[0] + '}sizeRepresents', {'val': 'w'}); b.find(b.tag.split('}')[0] + '}axId').addprevious(e)
    c = slide(prs, 'x', T.COLUMN_CLUSTERED, data(['2022', '2023', '2024', '2025'], Complaints=([310, 240, 170, 90], '0'))); c.has_title = False
    c.value_axis.reverse_order = True
    tmp = io.BytesIO(); prs.save(tmp); src = zipfile.ZipFile(tmp)
    doc = Document(); doc.core_properties.author = 'Old Port'
    doc.add_heading('Service report 2026', 0)
    doc.add_heading('Complaints', 1); doc.add_paragraph('Complaints received per year.'); doc.add_paragraph('CHART1')
    doc.add_heading('Office size', 1); doc.add_paragraph('Staff per office. A bigger bubble means more people.'); doc.add_paragraph('CHART2')
    raw = io.BytesIO(); doc.save(raw); old = zipfile.ZipFile(raw)
    charts = sorted(n for n in src.namelist() if re.match(r'ppt/charts/chart\d+\.xml$', n)); order = [charts[1], charts[0]]
    book = lambda c: re.search(r'Target="\.\./embeddings/([^"]+)"', src.read(c.replace('charts/', 'charts/_rels/') + '.rels').decode()).group(1)
    with zipfile.ZipFile(f'{OUT}/service-report.docx', 'w', zipfile.ZIP_DEFLATED) as z:
        for n in old.namelist():
            x = old.read(n)
            if n == '[Content_Types].xml':
                x = x.decode().replace('</Types>', ('' if 'Extension="xlsx"' in x.decode() else '<Default Extension="xlsx" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"/>') + ''.join(f'<Override PartName="/word/charts/chart{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>' for i in (1, 2)) + '</Types>')
            if n == 'word/_rels/document.xml.rels':
                x = x.decode().replace('</Relationships>', ''.join(f'<Relationship Id="rIdChart{i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="charts/chart{i}.xml"/>' for i in (1, 2)) + '</Relationships>')
            if n == 'word/document.xml':
                x = x.decode()
                for i, name in ((1, 'Complaints'), (2, 'Office size')):
                    x = x.replace(f'<w:r><w:t>CHART{i}</w:t></w:r>', f'<w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="5486400" cy="2926080"/><wp:docPr id="{i}" name="{name}"/><wp:cNvGraphicFramePr/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rIdChart{i}"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>')
            z.writestr(n, x)
        for i, c in enumerate(order, 1):
            z.writestr(f'word/charts/chart{i}.xml', src.read(c))
            z.writestr(f'word/charts/_rels/chart{i}.xml.rels', src.read(c.replace('charts/', 'charts/_rels/') + '.rels'))
            z.writestr(f'word/embeddings/{book(c)}', src.read(f'ppt/embeddings/{book(c)}'))

deck(); dashboard(); report()
