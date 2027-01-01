# Inventory API

The context of a small shop that tracks its inventory. Only people who work in the shop use it.

## Language

### People and access

**Employee**:
A person who works in the shop and can log in to the system. An employee and their login are one concept, not two.
_Avoid_: User, account, member

**Role**:
The position of an employee that determines what they are allowed to do. Every employee has exactly one role: admin or staff.
_Avoid_: Permission, group, access level

**Admin**:
The role of an employee who manages other employees.
_Avoid_: Administrator, owner, superuser, manager

**Staff**:
The role of an employee who does not manage other employees.
_Avoid_: Worker, regular user, cashier

**Deactivated employee**:
An employee who can no longer log in but is still on record. Deactivation can be reversed.
_Avoid_: Deleted, blocked, disabled, archived

**Session**:
The period during which an employee stays logged in on one client. It starts at login and ends at logout, at expiry, or when it is revoked. An employee can have several sessions at once.
_Avoid_: Token, login
