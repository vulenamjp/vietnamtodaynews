import "./load-env";

import { getConfig } from "@/server/config";
import { closeDb, openDb } from "@/server/db/client";

const file = getConfig().database.file;
const db = openDb(file); // applies pending migrations
closeDb(db);
console.log(`Migrations applied to ${file}`);
