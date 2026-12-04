"""Writes a small .xlsx (shared strings, inline string, numbers, a gap, a title row) for the agent test."""
import sys
import zipfile

path = sys.argv[1]
ct = ('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      '<Default Extension="xml" ContentType="application/xml"/></Types>')
wb = ('<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
      '<sheet name="Stock" sheetId="1" r:id="rId7"/></sheets></workbook>')
rels = ('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId7" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/stock.xml"/>'
        '</Relationships>')
sst = ('<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
       '<si><t>Stock Summary</t></si><si><t>Item Code</t></si><si><r><t>Closing </t></r><r><t>Stock</t></r></si>'
       '<si><t>UOM</t></si><si><t>TD01</t></si><si><t>Kgs</t></si><si><t>SOAP 75G</t></si></sst>')
sheet = ('<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
         '<row r="1"><c r="A1" t="s"><v>0</v></c></row>'
         '<row r="3"><c r="A3" t="s"><v>1</v></c><c r="C3" t="s"><v>2</v></c><c r="D3" t="s"><v>3</v></c></row>'
         '<row r="4"><c r="A4" t="s"><v>4</v></c><c r="C4"><v>12.5</v></c><c r="D4" t="s"><v>5</v></c></row>'
         '<row r="5"><c r="A5" t="s"><v>6</v></c><c r="C5"><v>40</v></c></row>'
         '<row r="6"><c r="A6" t="inlineStr"><is><t>NEW-1</t></is></c><c r="C6"><v>-2</v></c></row>'
         '</sheetData></worksheet>')
with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('[Content_Types].xml', ct)
    z.writestr('xl/workbook.xml', wb)
    z.writestr('xl/_rels/workbook.xml.rels', rels)
    z.writestr('xl/sharedStrings.xml', sst)
    z.writestr('xl/worksheets/stock.xml', sheet)
