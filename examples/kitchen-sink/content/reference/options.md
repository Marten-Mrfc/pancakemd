---
title: Options from a type
description: A list of fields that is read from TypeScript, Kotlin, Java, a JSON schema, a config file or a help text.
---

::options{from="./lamp.example.ts#LampConfig"}

## Options

Some fields, in this order:

::options{from="./lamp.example.ts#LampConfig" only="level, pin" prefix="short"}

From a JSON schema:

::options{from="./lamp.schema.json" prefix="hub"}

From a config file with comments, and only one section of it:

::options{from="./lantern.example.yml" prefix="file"}

::options{from="./lantern.example.yml#mqtt" prefix="mqtt"}

## Kotlin and Java

::options{from="./LampConfig.kt#LampConfig"}

::options{from="./BridgeSettings.java"}

## Commands

What a program prints for `--help`:

::options{from="./lantern.help.txt"}

One section, and some options:

::options{from="./lantern.help.txt#commands" prefix="some"}

::options{from="./lantern.help.txt" only="config, port" prefix="some"}

## Awkward cases

A type that contains itself:

::options{from="./lamp.example.ts#Change" prefix="change"}
