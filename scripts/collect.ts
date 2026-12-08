import './env';
import { collect } from '../lib/collect';
import { sql } from '../lib/db';

await collect();
await sql().end();
