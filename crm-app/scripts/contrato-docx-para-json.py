"""Converte o contrato .docx numa estrutura JSON que o gerador de PDF desenha.

Uso: python3 scripts/contrato-docx-para-json.py documentos/modelos/contrato.docx documentos/modelos/contrato.json

Cada [placeholder] vira um run {campo: <nome>} pela ORDEM em que aparece no
documento (ver CAMPOS abaixo), e cada caixa ☐ vira {chk: <modulo>}. Se o Word
mudar a quantidade ou a ordem dos [campos], ajuste CAMPOS: o script recusa
gerar o JSON quando a contagem nao bate, para nenhum campo cair no lugar errado.
"""
import zipfile, re, json, sys
from lxml import etree
W='{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
W14='{http://schemas.microsoft.com/office/word/2010/wordml}'
z=zipfile.ZipFile(sys.argv[1])
doc=etree.fromstring(z.read('word/document.xml'))
num=etree.fromstring(z.read('word/numbering.xml'))
# numId -> formato do nivel 0
abs_fmt={}
for a in num.findall(W+'abstractNum'):
    l=a.find(W+'lvl')
    abs_fmt[a.get(W+'abstractNumId')]=(l.find(W+'numFmt').get(W+'val'), l.find(W+'lvlText').get(W+'val'), l.find(W+'pPr'))
num_abs={n.get(W+'numId'):n.find(W+'abstractNumId').get(W+'val') for n in num.findall(W+'num')}
contador={}
placeholders=[]
CAMPOS=['cliente_razao','cliente_cnpj','cliente_endereco','cliente_representante_nome_cargo','limite_responsabilidade',
 'tecnica_numero','tecnica_versao','tecnica_data','cidade','data_assinatura',
 'softeum_executivo','softeum_executivo_cpf','cliente_representante_nome','cliente_representante_cargo','cliente_representante_cpf',
 'testemunha1_nome','testemunha1_cpf','testemunha2_nome','testemunha2_cpf',
 'anexo_razao_cnpj','plano','setup_valor','setup_condicao','inicio_cobranca_mensal','mensalidade_valor','franquia','excedente_valor',
 'ia_valor','ia_situacao','ia_inicio_cobranca','contas_email','numero_whatsapp','usuarios','erp_versao','integracao','servicos_adicionais',
 'vencimento_dia','forma_pagamento','prazo_inicial','renovacao','email_softeum','email_cliente',
 'condicoes_especiais','aprovado_por','categorias_especiais','contato_cliente','aprovacao_automatica','ia_conversa_compradores',
 'regras_aprovacao','limites_tolerancia','situacoes_revisao','responsaveis_regras']
MODULOS=['modulo_email','modulo_whatsapp','vendedor_ia']
caixas=[0]

def val(el,path,attr='val'):
    x=el.find(path) if el is not None else None
    return x.get(W+attr) if x is not None else None

def tw(v): return round(int(v)/20,2) if v not in (None,'') else None

def rprops(rpr):
    d={}
    if rpr is None: return d
    b=rpr.find(W+'b')
    if b is not None and b.get(W+'val') not in ('0','false'): d['b']=1
    i=rpr.find(W+'i')
    if i is not None and i.get(W+'val') not in ('0','false'): d['i']=1
    c=val(rpr,W+'color')
    if c and c!='auto': d['c']=c
    sz=val(rpr,W+'sz')
    if sz: d['sz']=int(sz)/2
    if rpr.find(W+'highlight') is not None or (rpr.find(W+'shd') is not None and val(rpr,W+'shd','fill') not in (None,'auto','FFFFFF')): d['hl']=1
    f=rpr.find(W+'rFonts')
    if f is not None and f.get(W+'ascii') in ('Calibri',): d['f']='sans'
    caps=rpr.find(W+'caps')
    if caps is not None: d['caps']=1
    sp=val(rpr,W+'spacing')
    if sp: d['ls']=tw(sp)
    return d

def runs_of(p):
    out=[]
    for el in p.iter():
        tag=el.tag
        if tag==W+'r':
            # ignora runs dentro de sdt de checkbox (tratados abaixo)
            anc=el.getparent()
            pr=rprops(el.find(W+'rPr'))
            for ch in el:
                if ch.tag==W+'t': out.append(dict(pr,t=ch.text or ''))
                elif ch.tag==W+'tab': out.append(dict(pr,t='\t'))
                elif ch.tag in (W+'br',W+'cr'): out.append(dict(pr,t='\n'))
                elif ch.tag==W+'drawing':
                    ext=ch.find('.//{http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing}extent')
                    if ext is not None: out.append({'t':'','img':'logo','w':round(int(ext.get('cx'))/12700,2),'h':round(int(ext.get('cy'))/12700,2)})
                elif ch.tag==W+'fldChar': pass
                elif ch.tag==W+'instrText':
                    ins=(ch.text or '').strip()
                    if ins.startswith('PAGE'): out.append({'t':'','pagina':1})
                    elif ins.startswith('NUMPAGES'): out.append({'t':'','paginas':1})
    # remove texto dos campos de pagina (o resultado cacheado vem logo depois do instr)
    limpo=[];pular=False
    for r in out:
        limpo.append(r)
    # junta runs de mesma formatacao
    m=[]
    for r in limpo:
        if m and {k:v for k,v in m[-1].items() if k!='t'}=={k:v for k,v in r.items() if k!='t'} and not any(k in r for k in ('chk','pagina','paginas','img')):
            m[-1]['t']+=r['t']
        else: m.append(dict(r))
    # quebra placeholders em runs proprios
    final=[]
    for r in m:
        if any(k in r for k in ('chk','pagina','paginas','img')): final.append(r); continue
        partes=re.split(r'(\[[^\]]*\]|[☐☒])',r['t'])
        for pt in partes:
            if not pt: continue
            if pt in '☐☒':
                final.append({'t':'','chk':MODULOS[caixas[0]%3]}); caixas[0]+=1
            elif re.fullmatch(r'\[[^\]]*\]',pt):
                placeholders.append(pt)
                if len(placeholders)>len(CAMPOS): raise SystemExit('Ha mais [campos] no Word do que em CAMPOS: %s'%pt)
                final.append(dict(r,t=pt,campo=CAMPOS[len(placeholders)-1]))
            else: final.append(dict(r,t=pt))
    return final

def para(p):
    ppr=p.find(W+'pPr')
    d={'k':'p'}
    st=val(ppr,W+'pStyle')
    if st: d['st']=st
    jc=val(ppr,W+'jc')
    if jc: d['al']={'center':'c','both':'j','right':'r','left':'l','start':'l','end':'r'}.get(jc,'l')
    sp=ppr.find(W+'spacing') if ppr is not None else None
    if sp is not None:
        if sp.get(W+'before'): d['sb']=tw(sp.get(W+'before'))
        if sp.get(W+'after'): d['sa']=tw(sp.get(W+'after'))
        if sp.get(W+'line'): d['lh']=int(sp.get(W+'line'))/240 if sp.get(W+'lineRule') in (None,'auto') else tw(sp.get(W+'line'))
        if sp.get(W+'lineRule')=='exact': d['lhx']=1
    ind=ppr.find(W+'ind') if ppr is not None else None
    if ind is not None:
        l=ind.get(W+'left') or ind.get(W+'start'); h=ind.get(W+'hanging'); f=ind.get(W+'firstLine')
        if l: d['il']=tw(l)
        if h: d['ih']=tw(h)
        if f: d['if']=tw(f)
    if ppr is not None and ppr.find(W+'keepNext') is not None: d['kn']=1
    shd=ppr.find(W+'shd') if ppr is not None else None
    if shd is not None and shd.get(W+'fill') not in (None,'auto'): d['bg']=shd.get(W+'fill')
    bdr=ppr.find(W+'pBdr') if ppr is not None else None
    if bdr is not None:
        lb=bdr.find(W+'left'); bb=bdr.find(W+'bottom'); tb=bdr.find(W+'top')
        if lb is not None: d['bl']=[lb.get(W+'color'),int(lb.get(W+'sz') or 8)/8]
        if bb is not None: d['bb']=[bb.get(W+'color'),int(bb.get(W+'sz') or 8)/8]
        if tb is not None: d['bt']=[tb.get(W+'color'),int(tb.get(W+'sz') or 8)/8]
    numpr=ppr.find(W+'numPr') if ppr is not None else None
    if numpr is not None:
        nid=val(numpr,W+'numId')
        if nid and nid!='0':
            a=num_abs.get(nid); fmt,txt,lpr=abs_fmt.get(a,('none','',None))
            contador[nid]=contador.get(nid,0)+1
            if fmt=='lowerLetter': d['rot']=txt.replace('%1',chr(96+contador[nid]))
            elif fmt=='decimal': d['rot']=txt.replace('%1',str(contador[nid]))
            if lpr is not None and 'il' not in d:
                li=lpr.find(W+'ind')
                if li is not None:
                    if li.get(W+'left') or li.get(W+'start'): d['il']=tw(li.get(W+'left') or li.get(W+'start'))
                    if li.get(W+'hanging'): d['ih']=tw(li.get(W+'hanging'))
    if ppr is not None and ppr.find(W+'pageBreakBefore') is not None: d['pb']=1
    pr=rprops(ppr.find(W+'rPr')) if ppr is not None else {}
    d['r']=runs_of(p)
    # quebra de pagina explicita
    if any(br.get(W+'type')=='page' for br in p.iter(W+'br')): d['pb']=1
    return d

def tabela(t):
    grid=[tw(g.get(W+'w')) for g in t.find(W+'tblGrid').findall(W+'gridCol')]
    rows=[]
    for tr in t.findall(W+'tr'):
        trpr=tr.find(W+'trPr')
        row={'c':[]}
        if trpr is not None and trpr.find(W+'tblHeader') is not None: row['h']=1
        for tc in tr.findall(W+'tc'):
            tcpr=tc.find(W+'tcPr')
            cell={'b':[]}
            span=val(tcpr,W+'gridSpan')
            if span: cell['sp']=int(span)
            shd=tcpr.find(W+'shd') if tcpr is not None else None
            if shd is not None and shd.get(W+'fill') not in (None,'auto'): cell['bg']=shd.get(W+'fill')
            va=val(tcpr,W+'vAlign')
            if va: cell['va']=va
            bd=tcpr.find(W+'tcBorders') if tcpr is not None else None
            if bd is not None:
                for lado in ('top','bottom','left','right'):
                    e=bd.find(W+lado)
                    if e is not None and e.get(W+'val') not in ('nil','none'): cell.setdefault('bd',{})[lado[0]]=[e.get(W+'color'),int(e.get(W+'sz') or 4)/8]
            for el in tc:
                if el.tag==W+'p': cell['b'].append(para(el))
                elif el.tag==W+'tbl': cell['b'].append(tabela(el))
                elif el.tag==W+'sdt':
                    for p in el.iter(W+'p'): cell['b'].append(para(p))
            row['c'].append(cell)
        rows.append(row)
    tblpr=t.find(W+'tblPr')
    d={'k':'t','g':grid,'rows':rows}
    bd=tblpr.find(W+'tblBorders') if tblpr is not None else None
    if bd is not None:
        for lado in ('top','bottom','left','right','insideH','insideV'):
            e=bd.find(W+lado)
            if e is not None and e.get(W+'val') not in ('nil','none'): d.setdefault('bd',{})[lado]=[e.get(W+'color'),int(e.get(W+'sz') or 4)/8]
    return d

blocos=[]
body=doc.find(W+'body')
for el in body:
    if el.tag==W+'p': blocos.append(para(el))
    elif el.tag==W+'tbl': blocos.append(tabela(el))
    elif el.tag==W+'sdt':
        for p in el.find(W+'sdtContent'):
            if p.tag==W+'p': blocos.append(para(p))
            elif p.tag==W+'tbl': blocos.append(tabela(p))
if len(placeholders)!=len(CAMPOS): raise SystemExit('O Word tem %d [campos] e CAMPOS lista %d'%(len(placeholders),len(CAMPOS)))
json.dump({'blocos':blocos,'textosOriginais':dict(zip(CAMPOS,placeholders))},open(sys.argv[2],'w'),ensure_ascii=False,separators=(',',':'))
print(len(blocos),'blocos,',len(placeholders),'campos,',caixas[0],'caixas')
