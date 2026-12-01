/**
 * Phase 2 verification file
 * Just imports to verify no syntax errors
 */

import { BinaryReader } from './protocol/reader.js';
import { BinaryWriter } from './protocol/writer.js';
import { tryDecodeFrame } from './protocol/frame.js';
import { Connection } from './network/connection.js';
import { ConnectionManager } from './network/connection-manager.js';
import { TcpServer } from './network/tcp-server.js';

console.log('Phase 2 modules imported successfully');
console.log({
  BinaryReader,
  BinaryWriter,
  tryDecodeFrame,
  Connection,
  ConnectionManager,
  TcpServer,
});
