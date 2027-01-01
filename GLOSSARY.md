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
The role of an employee who manages other employees and the list of products.
_Avoid_: Administrator, owner, superuser, manager

**Staff**:
The role of an employee who does not manage other employees or the list of products.
_Avoid_: Worker, regular user, cashier

**Deactivated employee**:
An employee who can no longer log in but is still on record. Deactivation can be reversed.
_Avoid_: Deleted, blocked, disabled, archived

**Session**:
The period during which an employee stays logged in on one client. It starts at login and ends at logout, at expiry, or when it is revoked. An employee can have several sessions at once.
_Avoid_: Token, login

### Inventory

**Product**:
A kind of goods that the shop keeps in its warehouse and tracks by quantity. It is the kind, not a single physical piece.
_Avoid_: Item, good, article

**SKU**:
The code that the shop gives a product to identify it. No two products share a SKU, and letter case does not distinguish them.
_Avoid_: Article, product code, barcode

**Unit**:
The measure in which the quantity of a product is counted: pieces, kilograms, litres or metres. Every product has exactly one unit.
_Avoid_: Measure, UOM, dimension

**Deactivated product**:
A product with zero stock that the shop no longer uses but that is still on record. It gets no new movements until it is reactivated.
_Avoid_: Deleted, archived, discontinued

**Movement**:
A permanent record that a quantity of one product entered or left the warehouse, and of the employee who recorded it. Every movement is either a receipt or a write-off.
_Avoid_: Transaction, operation, stock change

**Receipt**:
A movement that adds a quantity of a product to the warehouse.
_Avoid_: Delivery, income, arrival

**Write-off**:
A movement that takes a quantity of a product out of the warehouse for any reason, including a sale. It is not limited to loss or damage.
_Avoid_: Issue, expense, withdrawal, sale

**Stock**:
The quantity of a product that is in the warehouse now. It is never negative.
_Avoid_: Balance, remainder, inventory level
