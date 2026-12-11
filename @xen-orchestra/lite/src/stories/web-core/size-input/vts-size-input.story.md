# Usage

A size field: the user types a number and picks a unit (MiB, GiB or TiB), the model holds the size in bytes. A cleared
input gives an empty value. A size set from outside shows in the largest unit giving a number of at least 1.
It shows two decimals at most, so a size under 0.005 of the smallest unit shows as 0.

```vue-template
<VtsSizeInput v-model="diskSize" label="Disk size" />
```
