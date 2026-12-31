# Usage

A number field with its label and its info, warning and error messages, ready for the field bindings of a validated
form. A cleared input gives `undefined`, not `0`. Text that is not a number gives `NaN`: add the `integer` or `decimal`
rule to the field so that the form shows an error and cannot be submitted.

```vue-template
<VtsNumberInput v-model="quantity" label="Quantity" info="Between 1 and 8" />
```
