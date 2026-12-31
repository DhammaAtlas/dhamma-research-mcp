import {createHash} from 'node:crypto'
const digest = text => createHash('sha256').update(text).digest('hex')
export function publicEntry({quote,patterns,...metadata}) {
  return {...metadata, fingerprints: patterns.map(pattern => {
    const text=pattern.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase()
      .replace(/[^a-z0-9\u0d80-\u0dff\s]/gi,' ').replace(/\s+/g,' ').trim()
    if(!text) throw Error('Empty pattern')
    return [text.split(' ').length,digest(text)]
  })}
}
export function matcher(normalized) {
  const words=normalized.split(' ')
  const cache=new Map()
  return entry => entry.fingerprints.some(([size,hash])=>{
    if(!cache.has(size)){
      const set=new Set()
      for(let i=0;i+size<=words.length;i++) set.add(digest(words.slice(i,i+size).join(' ')))
      cache.set(size,set)
    }
    return cache.get(size).has(hash)
  })
}
