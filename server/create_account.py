#!/usr/bin/env python3
"""AION seller account admin — run ON the HK server only.

Creates one login per factory role (owner / export / finance), max 3 per factory.
The password is typed at a hidden prompt (never on the command line, never stored
in plain text — only a PBKDF2-HMAC-SHA256 hash with a per-user salt is saved).

Examples (on the server):
  python3 /opt/aion/create_account.py --factory xinruilai --role owner  --username xinruilai-boss
  python3 /opt/aion/create_account.py --factory xinruilai --role export --username xinruilai-export
  python3 /opt/aion/create_account.py --factory xinruilai --role finance --username xinruilai-finance
  python3 /opt/aion/create_account.py --list
  python3 /opt/aion/create_account.py --factory xinruilai --role owner --username xinruilai-boss --replace
"""
import argparse, getpass, hashlib, os, secrets, sqlite3, sys

DB_PATH = os.environ.get('AION_DB_PATH', '/opt/aion/events.db')
ITERATIONS = 600000
ROLES = ('owner', 'export', 'finance')
MAX_PER_FACTORY = 3


def connect():
    db = sqlite3.connect(DB_PATH)
    db.execute('PRAGMA journal_mode=WAL')
    db.execute('create table if not exists users(username text primary key,factory text not null,role text not null,pw_hash text not null,salt text not null,iterations integer not null,failed integer not null default 0,locked_until real not null default 0,created_at text default current_timestamp)')
    db.execute('create table if not exists sessions(token_hash text primary key,username text not null,factory text not null,role text not null,expires_at real not null,created_at text default current_timestamp)')
    db.commit()
    return db


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--factory')
    ap.add_argument('--role', choices=ROLES)
    ap.add_argument('--username')
    ap.add_argument('--replace', action='store_true', help='reset password / replace existing account')
    ap.add_argument('--list', action='store_true', help='list accounts (no passwords)')
    a = ap.parse_args()
    db = connect()
    if a.list:
        for row in db.execute('select factory,role,username,created_at from users order by factory,role'):
            print('%s\t%s\t%s\t%s' % row)
        return
    if not (a.factory and a.role and a.username):
        ap.error('--factory, --role and --username are required (or use --list)')
    factory = a.factory.strip().lower()
    username = a.username.strip()
    existing = db.execute('select factory,role from users where username=?', (username,)).fetchone()
    if existing and not a.replace:
        sys.exit('username already exists; use --replace to reset its password')
    same_role = db.execute('select username from users where factory=? and role=?', (factory, a.role)).fetchone()
    if same_role and same_role[0] != username and not a.replace:
        sys.exit('factory %s already has a %s account (%s); use --replace to take over' % (factory, a.role, same_role[0]))
    count = db.execute('select count(*) from users where factory=?', (factory,)).fetchone()[0]
    if count >= MAX_PER_FACTORY and not existing and not (same_role and a.replace):
        sys.exit('factory %s already has %d accounts (max %d)' % (factory, count, MAX_PER_FACTORY))
    pw1 = getpass.getpass('Set password (min 10 chars, hidden): ')
    if len(pw1) < 10:
        sys.exit('password too short (min 10 chars)')
    pw2 = getpass.getpass('Repeat password: ')
    if pw1 != pw2:
        sys.exit('passwords do not match')
    salt = secrets.token_hex(16)
    pw_hash = hashlib.pbkdf2_hmac('sha256', pw1.encode('utf-8'), bytes.fromhex(salt), ITERATIONS).hex()
    if same_role and same_role[0] != username:
        db.execute('delete from sessions where username=?', (same_role[0],))
        db.execute('delete from users where username=?', (same_role[0],))
    db.execute('insert or replace into users(username,factory,role,pw_hash,salt,iterations,failed,locked_until) values(?,?,?,?,?,?,0,0)',
               (username, factory, a.role, pw_hash, salt, ITERATIONS))
    db.execute('delete from sessions where username=?', (username,))
    db.commit()
    print('OK: factory=%s role=%s username=%s (password stored as hash only)' % (factory, a.role, username))


if __name__ == '__main__':
    main()
