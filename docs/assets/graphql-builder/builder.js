(() => {
const g = StudioGraphQL
const json = x => JSON.stringify(x, null, 2)
const named = f => g.getNamedType(f.type)
const unwrap = t => g.isNonNullType(t) ? t.ofType : t

function mount() {
  const root = document.getElementById('graphql-builder')
  if (!root || root.dataset.ready) return
  const {methods, descriptions} = JSON.parse(root.querySelector('script').textContent)
  root.dataset.ready = '1'
  root.innerHTML = `
    <header><div><small>GRAPHQL &nbsp; / &nbsp; STUDIO 0.1</small><h2>Конструктор запросов</h2></div>
      <button id="expand">На весь экран</button></header>
    <div class="panels">
      <section><small>01 &nbsp; МЕТОД И ПАРАМЕТРЫ</small>
        <select id="method" aria-label="Метод"></select><div id="params"></div>
        <hr><small>02 &nbsp; ПОЛЯ ЗАПРОСА</small>
        <input id="search" type="search" placeholder="Поиск по названию, полю, описанию">
        <div class="bar"><select id="category" aria-label="Категория"></select>
        <label><input type="checkbox" id="only"> Выбранные</label>
        <button id="reset">Сбросить</button></div>
        <div class="bar"><button id="saveFields">Сохранить поля</button><button id="loadFields">Восстановить</button><span id="saved" class="hint"></span></div>
        <div id="tree"></div>
      </section>
      <section class="preview"><small>03 &nbsp; РЕЗУЛЬТАТ</small><p id="count"></p>
        <div id="tabs" class="bar"></div><pre id="code"></pre>
        <div id="status" role="status"></div><button id="copy">Копировать</button>
        <p class="hint">Локальная генерация · Без отправки в API</p>
      </section>
    </div>`
  const $ = id => root.querySelector('#'+id)
  function add(parent, tag, text='', cls='') {
    const e = document.createElement(tag)
    e.textContent = text
    e.className = cls
    parent.append(e)
    return e
  }
  let schema, main, blocks, current=0, result, text
  methods.forEach((m,i)=>$('method').add(new Option((m.title || m.name)+' · '+m.name,i)))
  const tabs = ['GraphQL','Variables','JSON Body','Пример ответа']
  tabs.forEach((name,i)=>add($('tabs'),'button',name).onclick=()=>{current=i; show()})
  $('expand').onclick=()=>{
    $('expand').textContent=root.classList.toggle('wide')?'Свернуть':'На весь экран'
  }
  root.onkeydown=e=>{if(e.key==='Escape') root.classList.remove('wide'), $('expand').textContent='На весь экран'}

  function argumentsFor(parent, field, meta) {
    return field.args.map(a=>{
      const info=meta.arguments?.[a.name] || {}
      const type=unwrap(a.type), required=g.isNonNullType(a.type) && a.defaultValue===undefined
      const label=add(parent,'div','','argument')
      const title=add(label,'label', a.name+' · '+a.type+(required?' *':'')+
        (a.defaultValue!==undefined?' = '+JSON.stringify(a.defaultValue):''))
      const choices=g.isEnumType(type)?type.getValues().map(v=>v.name):type.name==='Boolean'?['true','false']:null
      const complex=g.isListType(type)||g.isInputObjectType(type)
      const input=add(title,choices?'select':complex?'textarea':'input')
      if(choices) {
        input.add(new Option('—',''))
        choices.forEach(v=>input.add(new Option(v,v)))
      }
      input.placeholder=info.example!==undefined?String(typeof info.example==='object'?json(info.example):info.example):complex?'JSON':'Значение'
      const mode=add(label,'select')
      mode.setAttribute('aria-label','Режим '+a.name)
      mode.add(new Option('Авто','auto'))
      mode.add(new Option('Передать','value'))
      if(!g.isNonNullType(a.type)) mode.add(new Option('null','null'))
      mode.onchange=()=>{input.disabled=mode.value==='null'; update()}
      input.oninput=update
      const hint=[info.description || a.description,complex?'JSON · '+String(type):'',
        g.isInputObjectType(g.getNamedType(type))?Object.values(g.getNamedType(type).getFields()).map(f=>f.name+': '+f.type).join(', '):''].filter(Boolean).join(' · ')
      if(hint) add(parent,'div',hint,'hint')
      return {a,input,mode,complex,type,required}
    })
  }

  function make(parent,f,meta={},top=false) {
    if(typeof meta==='string') meta={title:meta}
    const type=named(f), leaf=g.isLeafType(type)
    const box=add(parent,'div','',top?'block':'child')
    const row=add(box,'div','','row')
    const check=add(row,'input')
    check.type='checkbox'
    check.setAttribute('aria-label',f.name)
    const btn=add(row,'button',(meta.title?meta.title+' · ':'')+f.name)
    add(row,'span',String(f.type)+(f.deprecationReason!=null?' · deprecated':''),'hint').title=f.deprecationReason || ''
    const inner=add(box,'div','','inner')
    inner.hidden=true
    const node={f,meta,box,check,inner,kids:[],args:[],leaf}
    const desc=meta.description||f.description||type.description
    if(desc) add(inner,'div',desc,'hint')
    node.open=()=>{
      inner.hidden=false
      btn.setAttribute('aria-expanded','true')
      if(node.ready)return
      node.ready=true
      node.args=argumentsFor(inner,f,meta)
      if(!leaf) {
        const fields=Object.values(type.getFields?.() || {})
        if(g.isAbstractType(type)) add(inner,'div','Доступны общие поля. Фрагменты по типам не поддерживаются.','hint')
        const bulk=add(inner,'button','Выбрать простые поля')
        bulk.onclick=()=>{
          node.kids.filter(k=>k.leaf && k.f.deprecationReason==null).forEach(k=>{k.check.checked=true;if(k.f.args.length) k.open()})
          update()
        }
        node.kids=fields.map(child=>make(inner,child,meta.fields?.[child.name]))
      }
    }
    node.clear=()=>{
      check.checked=check.indeterminate=false
      node.kids.forEach(k=>k.clear())
    }
    check.onchange=()=>{
      if(!check.checked)node.clear()
      else if(!leaf || f.args.length)node.open()
      update()
    }
    btn.onclick=()=>{
      if(leaf && !f.args.length) return check.click()
      if(inner.hidden) node.open()
      else {inner.hidden=true;btn.setAttribute('aria-expanded','false')}
    }
    btn.title=desc || f.name
    return node
  }

  function init(){
    $('saved').textContent=''
    const m=methods[$('method').value]
    schema=g.buildSchema(m.sdl)
    const f=schema.getQueryType().getFields()[m.name]
    $('params').replaceChildren()
    $('tree').replaceChildren()
    main={f,args:argumentsFor($('params'),f,{}),meta:{},leaf:g.isLeafType(named(f))}
    blocks=Object.values(named(f).getFields?.()||{}).map(b=>make($('tree'),b,descriptions[m.name+'.'+b.name]||descriptions[b.name],true))
    main.kids=blocks
    $('category').replaceChildren(new Option('Все категории',''))
    new Set(blocks.map(b=>b.meta.category||'Прочее')).forEach(c=>$('category').add(new Option(c,c)))
    $('only').checked=false
    $('search').value=''
    update()
  }

  function filter(){
    const term=$('search').value.trim().toLowerCase(), cat=$('category').value
    function matches(f,meta,seen){
      if([f.name,f.description,named(f).description,JSON.stringify(meta)].join(' ').toLowerCase().includes(term))return true
      const type=named(f)
      if(seen.has(type))return false
      seen.add(type)
      return Object.values(type.getFields?.()||{}).some(child=>matches(child,{},seen))
    }
    for(const b of blocks) b.box.hidden=Boolean(($('only').checked&&!b.check.checked) ||
      (cat && cat!==(b.meta.category||'Прочее')) || (term&&!matches(b.f,b.meta,new Set())))
  }
  function update(){
    const variables={}, defs=[], errors=[]
    let leaves=0
    function build(n,path){
      const name=n.f.name, type=named(n.f)
      const parts=[], sample={}
      for(const k of n.kids){
        const child=build(k,path+'_'+k.f.name)
        if(child){parts.push(child.query);sample[k.f.name]=child.example}
      }
      if(n!==main){
        if(!n.leaf && parts.length) n.check.checked=true
        if(!n.check.checked)return
      }
      if(!n.leaf&&!parts.length){
        errors.push(n===main?'Выберите поля в каталоге.':'Выберите поля внутри '+name)
        return
      }
      const args=[]
      for(const {a,input,mode,type,complex,required} of n.args){
        const raw=input.value
        if(mode.value==='auto' && raw===''){
          if(required)errors.push(name+' → '+a.name+' обязательно')
          continue
        }
        let key=path+'_'+a.name
        while(Object.hasOwn(variables,key))key+='_'
        try{
          variables[key]=mode.value==='null'?null:complex||['Int','Float','Boolean'].includes(type.name)?JSON.parse(raw):raw
          defs.push('$'+key+': '+a.type)
          args.push(a.name+': $'+key)
        }catch{errors.push(name+' → '+a.name+' проверьте формат JSON')}
      }
      if(n.leaf)leaves++
      const value=n.meta.example??(n.leaf?(type.getValues?.()[0]?.name??({Int:1,Float:1.5,Boolean:true,ID:'42'}[type.name]??'Пример')):sample)
      function wrap(t){t=unwrap(t);return g.isListType(t)?[wrap(t.ofType)]:value}
      return {query:name+(args.length?'('+args.join(', ')+')':'')+(parts.length?' { '+parts.join(' ')+' }':''),example:wrap(n.f.type)}
    }
    const built=build(main,main.f.name)
    $('count').textContent='Блоков '+blocks.filter(b=>b.check.checked).length+' / '+blocks.length+'   ·   Полей '+leaves
    filter()
    result=null
    if(built){
      try{
        const ast=g.parse('query Studio'+(defs.length?'('+defs.join(', ')+')':'')+' { '+built.query+' }')
        const query=g.print(ast)
        const validation=g.validate(schema,ast)
        const values=g.getVariableValues(schema,ast.definitions[0].variableDefinitions,variables)
        errors.push(...validation.concat(values.errors||[]).map(e=>e.message))
        result=[query,json(variables),json({query,variables}),json({data:{[main.f.name]:built.example}})]
      }catch(e){errors.push(e.message)}
    }
    $('status').textContent=errors.join('\n')||'✓ Запрос прошёл проверку по схеме'
    $('status').className=errors.length?'warn':'ok'
    $('copy').disabled=!!errors.length
    show()
  }

  function show(){
    Array.from($('tabs').children).forEach((b,i)=>b.classList.toggle('active',i===current))
    text=result?.[current]||''
    $('code').textContent=text||'# Здесь появится запрос'
    $('copy').textContent='Копировать'
  }
  $('copy').onclick=async()=>{
    try{await navigator.clipboard.writeText(text);$('copy').textContent='Скопировано'}
    catch{
      const range=document.createRange()
      range.selectNodeContents($('code'))
      window.getSelection().removeAllRanges()
      window.getSelection().addRange(range)
      $('copy').textContent='Нажмите Ctrl+C'
    }
  }
  $('search').oninput=$('only').onchange=$('category').onchange=filter
  const storageKey=()=>location.pathname+'#studio/'+main.f.name
  $('saveFields').onclick=()=>{
    function selected(nodes){
      return Object.fromEntries(nodes.filter(k=>k.check.checked).map(k=>[k.f.name,selected(k.kids)]))
    }
    try{
      localStorage.setItem(storageKey(),JSON.stringify(selected(blocks)))
      $('saved').textContent='Сохранён выбор без значений'
    }catch{$('saved').textContent='Хранилище недоступно'}
  }
  $('loadFields').onclick=()=>{
    function restore(nodes,data){
      nodes.forEach(k=>{
        if(!Object.hasOwn(data,k.f.name))return
        k.check.checked=true
        if(!k.leaf||k.f.args.length)k.open()
        restore(k.kids,data[k.f.name])
      })
    }
    try{
      const saved=JSON.parse(localStorage.getItem(storageKey()))
      if(!saved){$('saved').textContent='Нет сохранённых полей';return}
      init()
      restore(blocks,saved)
      update()
    }catch{$('saved').textContent='Не удалось прочитать шаблон'}
  }
  $('reset').onclick=$('method').onchange=init
  init()
}
if(typeof document$!=='undefined')document$.subscribe(mount)
else if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount)
else mount()
})()
