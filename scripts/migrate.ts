import './env';
import { readFileSync } from 'node:fs';
import { sql } from '../lib/db';

const db = sql();
await db.unsafe(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
console.log('データベースの準備ができました');
await db.end();
