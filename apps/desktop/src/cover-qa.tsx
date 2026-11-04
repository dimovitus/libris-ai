import React from 'react';
import { createRoot } from 'react-dom/client';
import { BookCoverDialog } from './components/BookCoverDialog';
import { normalizeCover } from './lib/bookCovers';
import type { LibrisDatabase } from '@libris/db';
import wasm from 'sql.js/dist/sql-wasm.wasm?url';
import './fonts.css'; import '@libris/ui/styles.css'; import './app.css';
const book = { id: 'cover-qa-only', title: 'ЕВАНГЕЛИЕ ОТ МАРКА', authors: [], format: 'txt' as const, importedAt: 1, updatedAt: 1 };
let saved: string | null = null; const db = { updateBookCover: async (_id: string, data: string | null) => { saved = data; }, getBook: async () => ({ ...book, coverDataUrl: saved ?? undefined }) } as LibrisDatabase;
async function run() {
 const canvas = document.createElement('canvas'); canvas.width=240;canvas.height=360;
 const ctx = canvas.getContext('2d')!;ctx.fillStyle='#245b50';ctx.fillRect(0,0,240,360);ctx.fillStyle='#eee4ce';ctx.font='22px Georgia';ctx.fillText('LIBRIS',28,190);
 const png = await new Promise<Blob>(r => canvas.toBlob(b => r(b!), 'image/png'));
 const res = new Response(await png.arrayBuffer());Object.defineProperty(res,'headers',{value:new Headers({'content-type':'image/png'})});
 const empty = await res.blob(); if(empty.type) throw Error('Reproduction failed');
 const image = await normalizeCover(empty); if(!image.startsWith('data:image/jpeg')) throw Error('Normalization failed');
 let rejected=false;try{await normalizeCover(new Blob(['<html>bad</html>'],{type:'image/jpeg'}));}catch{rejected=true;}if(!rejected)throw Error('Invalid payload accepted');
 await db.updateBookCover(book.id,image);
 if((await db.getBook(book.id))?.coverDataUrl!==image)throw Error('DB readback failed');
 await db.updateBookCover(book.id,null);if((await db.getBook(book.id))?.coverDataUrl)throw Error('Remove failed');
 createRoot(document.getElementById('root')!).render(<><p>PASS: empty MIME reproduced; image normalized; invalid image rejected; test adapter save/read/remove (not native SQLite).</p><BookCoverDialog book={book} db={db} locale="ru" onSaved={async()=>{const stored=await db.getBook(book.id);if(!stored?.coverDataUrl)throw Error('No saved cover');document.title='PASS saved cover';}} onClose={()=>{document.querySelector('dialog')?.close();}} /></>);
}
run().catch(e=>document.body.textContent=String(e));
