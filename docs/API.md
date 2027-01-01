# HTTP API Reference

Real Express server implemented in
[`src/server.ts`](../src/server.ts). In MTConnect terms this process is an
**agent**: it serves the three read-only requests every MTConnect client
expects (`/probe`, `/current`, `/sample`) over HTTP, with MTConnect 1.7
documents. It can also read another adapter's SHDR stream and serve its own as
SHDR to an agent such as `cppagent` (both off by default, see below). No XML library: the
documents are built by hand, since the payload shape is fixed and small. Every
response is validated against the official MTConnect 1.7 schemas in
`tests/xsd-validation.test.ts`.

Listens on `0.0.0.0:5000` by default (`HYDRA_UMC_MTCONNECT_PORT` and `HYDRA_UMC_MTCONNECT_HOST` env vars to override; the shared `PORT` still works as a last resort and prints a warning, so a variable shared by several services cannot move this one by accident; a port or interval setting that is not a valid number stops the start instead of being replaced by a default). No authentication on its own routes - this mirrors how real MTConnect agents are deployed on a factory LAN. (The adapter itself authenticates *to* HYDRA-UMC-SERVER: see below.)

All endpoints share one `Header` block (`creationTime`, `instanceId`, `bufferSize`, ...). `instanceId` is fixed per process; the Streams header also carries the sequence range the agent really holds.

---

## `GET /probe`

`GET /probe?shdr=1` (only the exact value `1`) returns the same model without the `nativeUnits` attributes. It is the model to give an agent such as cppagent that reads the SHDR output: the SHDR values are already in the declared units, and an agent that found `nativeUnits="FAHRENHEIT"` would convert a Celsius value a second time. The same query works on `GET /<device>/probe`.

The static device model: the agent itself (the schema models it as a device of its own, with an `agent_avail` DataItem) and the HydraNodes with the `DataItem`s each one exposes. **By default exactly one HydraNode** (`hydra_umc_1`). With `HYDRA_UMC_MTCONNECT_DEVICE_PER_ROBOT=1` (and `HYDRA_UMC_SERVER_URL`) it generates one device per robot of HYDRA-UMC-SERVER's roster instead, see "One device per robot" below.

**Response** - `200`, `Content-Type: application/xml`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<MTConnectDevices xmlns="urn:mtconnect.org:MTConnectDevices:1.7">
  <Header creationTime="2000-01-01T00:00:00.000Z" sender="HYDRA-UMC-MTCONNECT-ADAPTER" instanceId="1234567890" version="X.Y.Z" bufferSize="10000" deviceModelChangeTime="2000-01-01T00:00:00.000Z" assetBufferSize="1" assetCount="0"/>
  <Devices>
    <Agent id="agent" name="Agent" uuid="hydra-umc-mtconnect-adapter">
      <Description manufacturer="JuanenRac (Electro Hobby 3D)">HYDRA-UMC-MTCONNECT-ADAPTER process</Description>
      <DataItems>
        <DataItem id="agent_avail" category="EVENT" type="AVAILABILITY"/>
      </DataItems>
    </Agent>
    <Device id="hydra_umc_1" name="HydraNode_1" uuid="hydra-umc-node-1">
      <Description manufacturer="JuanenRac (Electro Hobby 3D)">HYDRA-UMC multi-robot micro-factory cell</Description>
      <DataItems>
        <DataItem id="execution" category="EVENT" type="EXECUTION"/>
        <DataItem id="avail" category="EVENT" type="AVAILABILITY"/>
        <DataItem id="spindle_temp" category="SAMPLE" type="TEMPERATURE" units="CELSIUS" nativeUnits="FAHRENHEIT"/>
        <DataItem id="asset_chg" category="EVENT" type="ASSET_CHANGED"/>
        <DataItem id="asset_rem" category="EVENT" type="ASSET_REMOVED"/>
      </DataItems>
    </Device>
  </Devices>
</MTConnectDevices>
```

`Header@version` is the version of this agent (the package version).

The device declares `ASSET_CHANGED` and `ASSET_REMOVED`, which MTConnect asks of every Device since version 1.2; it has no assets, so both stay `UNAVAILABLE`. A deployment whose reader reports more (a `CONDITION`, for example) declares it with the `extraItems` option of `buildApp()`; it then appears in this document and starts `UNAVAILABLE` like every DataItem.

### One device

`GET /<device>/probe`, `/<device>/current` and `/<device>/sample` answer for one device, named by its `name` (`HydraNode_1`) or its `uuid`. `/probe` keeps the Agent in the document, which the schema requires of every `Devices` element; `/current` and `/sample` leave the agent's own stream out. Any other name is a `NO_DEVICE` error. The bare routes describe the agent and the device, as before.

### One device per robot

With `HYDRA_UMC_MTCONNECT_DEVICE_PER_ROBOT=1` the model follows the roster of HYDRA-UMC-SERVER (`HYDRA_UMC_ROBOT_ID` keeps only that robot). Every robot is a Device `Robot_<id>` (`id="hydra_umc_robot_<id>"`, `uuid="hydra-umc-robot-<id>"`) whose DataItem ids carry the robot (`robot_<id>_execution`, `robot_<id>_avail`, `robot_<id>_asset_chg`, `robot_<id>_asset_rem`), so ids never collide inside the agent. `HydraNode_1` is not served any more once a robot is known (until then it stands in, so the document stays valid). A robot that appears later is declared and `deviceModelChangeTime` moves; one that leaves the roster turns `UNAVAILABLE`; a source that is down turns every robot `UNAVAILABLE`. `/Robot_<id>/probe`, `/current` and `/sample` answer for one robot (by name or uuid); any other name is `NO_DEVICE`, and its message lists the robots served. The SHDR output, if on, keeps the same ids. Off by default: with the variable unset the documents are exactly the single-device ones above.

---

## Where the data comes from

[`src/reader.ts`](../src/reader.ts)'s `CachedReader` polls the configured `MachineReader` at most once every `POLL_INTERVAL_MS` (default `1000`; `0` reads on every request). [`src/dataitem.ts`](../src/dataitem.ts) converts a numeric value's native unit to the MTConnect one ([`src/units.ts`](../src/units.ts)) and classifies its quality; a string EVENT value passes through. A value that is missing, not a number, of an unknown unit, or older than `MAX_SAMPLE_AGE_MS` (when set) is reported as MTConnect's own `UNAVAILABLE` value. The reason (no data, unit conversion, source down, stale) is not part of the document: the schema has no attribute for it.

Three sources exist (see [`.env.example`](../.env.example)):

- **No source configured** (the default): nothing is known about any machine, so **every DataItem is `UNAVAILABLE`**. A deployment that is not connected to a HYDRA-UMC-SERVER never presents a machine as available.
- **`HYDRA_UMC_MTCONNECT_DEMO=1`**: a synthetic `FixtureMachineReader` (`execution: READY`, `avail: AVAILABLE`, `spindle_temp: 140 F`) for a demonstration. The device's description says `DEMONSTRATION DATA` and its `uuid` is `hydra-umc-node-demo`, so the data cannot be mistaken for a machine.
- **`HydraServerMachineReader`** ([`src/hydraServerReader.ts`](../src/hydraServerReader.ts), `HYDRA_UMC_SERVER_URL` set): polls a live HYDRA-UMC-SERVER's `GET /api/settings` and derives `avail`/`execution` from one robot's state (`HYDRA_UMC_ROBOT_ID`, default: the first robot in the roster):
  - HYDRA-UMC-SERVER only answers `GET /api/settings` to a logged-in account, so the reader needs a credential: `HYDRA_UMC_SERVER_TOKEN` (a token the server already issued), or `HYDRA_UMC_SERVER_USER` + `HYDRA_UMC_SERVER_PASSWORD` (it logs in with `POST /api/login`, and logs in again once when the session is refused with 401/403). With none, or with a refused one, the read fails and every DataItem is `UNAVAILABLE`. A response larger than 4 MiB is refused (counted in bytes as it arrives). A credential sent over plain `http://` to another machine is warned about at the start; `HYDRA_UMC_MTCONNECT_REQUIRE_TLS_FOR_LOGIN=1` (off by default) refuses to start instead.
  - `avail` is `AVAILABLE` when the robot's `online` flag is true. That flag is the one HYDRA-UMC-SERVER keeps for the robot and the operator interface toggles: it says the robot is enabled there, not that its controller answered.
  - `execution` is `UNAVAILABLE` while the robot is not available; otherwise it is derived from the robot's `playbackState`: playing+paused -> `INTERRUPTED`; playing -> `ACTIVE`; finished -> `PROGRAM_COMPLETED`; otherwise `READY`.
  - `spindle_temp` is `UNAVAILABLE`: nothing in HYDRA-UMC-SERVER's robot shape corresponds to a temperature sensor yet.
  - A robot that cannot be found in the roster, or the server being unreachable, both make every DataItem `UNAVAILABLE`.

---

## The observation buffer

Every change of a DataItem is an **observation** with its own, unique, increasing `sequence` number. A DataItem gets a new observation only when its value changed (a repeated value is not a new observation). The agent keeps the newest `MTCONNECT_BUFFER_SIZE` observations (default `10000`; the same number is `bufferSize` in the headers) and reports the range it really holds in the Streams header: `firstSequence` (oldest held), `lastSequence` (newest), `nextSequence` (`lastSequence + 1`: what to pass as `from` to receive only what is new).

When the process starts, every DataItem has an `UNAVAILABLE` observation (and `agent_avail` an `AVAILABLE` one), as an MTConnect agent reports before its first data; so the buffer is never empty and a client never meets a DataItem without an observation.

---

## `GET /current?at=<sequence>`

The newest observation of every DataItem, grouped in a `DeviceStream` for the agent and one for the HydraNode.

With `at`, the state as it stood at that sequence: the newest observation of each DataItem with a sequence up to `at`. A DataItem whose observations up to `at` have already left the buffer is left out. `at` outside `firstSequence`..`lastSequence` is an `OUT_OF_RANGE` error and a value that is not a non-negative integer is `INVALID_REQUEST`. The header still reports where the stream stands now.

**Response** - `200`, `Content-Type: application/xml`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<MTConnectStreams xmlns="urn:mtconnect.org:MTConnectStreams:1.7">
  <Header creationTime="2000-01-01T00:00:00.000Z" sender="HYDRA-UMC-MTCONNECT-ADAPTER" instanceId="1234567890" version="X.Y.Z" bufferSize="10000" deviceModelChangeTime="2000-01-01T00:00:00.000Z" nextSequence="8" firstSequence="1" lastSequence="7"/>
  <Streams>
    <DeviceStream name="Agent" uuid="hydra-umc-mtconnect-adapter">
      <ComponentStream componentId="agent" component="Device" name="Agent">
        <Events>
          <Availability dataItemId="agent_avail" timestamp="2000-01-01T00:00:00.000Z" sequence="1">AVAILABLE</Availability>
        </Events>
      </ComponentStream>
    </DeviceStream>
    <DeviceStream name="HydraNode_1" uuid="hydra-umc-node-1">
      <ComponentStream componentId="hydra_umc_1" component="Device" name="HydraNode_1">
        <Events>
          <Availability dataItemId="avail" timestamp="2000-01-01T00:00:05.000Z" sequence="5">AVAILABLE</Availability>
          <Execution dataItemId="execution" timestamp="2000-01-01T00:00:05.000Z" sequence="6">READY</Execution>
        </Events>
        <Samples>
          <Temperature dataItemId="spindle_temp" timestamp="2000-01-01T00:00:06.000Z" sequence="7">UNAVAILABLE</Temperature>
        </Samples>
      </ComponentStream>
    </DeviceStream>
  </Streams>
</MTConnectStreams>
```

(`units` is declared once in `/probe`; a stream value never repeats it.) A source that is down makes every DataItem `UNAVAILABLE` and the response stays a `200`.

---

## `GET /sample?from=<sequence>&count=<n>`

The observations with `sequence >= from` (`from` is **inclusive**), in sequence order, at most `count` (default `100`, at most `1000`). A client that continues from the `nextSequence` of its previous answer receives every change exactly once:

```text
GET /current                 -> nextSequence="8"
GET /sample?from=8           -> the observations 8, 9, 10 ... nextSequence="11"
GET /sample?from=11          -> (nothing new yet) empty Streams, nextSequence="11"
```

- **`from` omitted**: starts at `firstSequence`.
- **`from` equal to `nextSequence`**: a valid, empty `<Streams/>`: nothing new has happened.
- **`from` below `firstSequence`** (older than the buffer holds, or `0`) or **above `nextSequence`** (a sequence this agent has not produced, for example a cursor from a previous instance): an `OUT_OF_RANGE` error, never a silent mix of old and new data. A restart changes `instanceId` and starts the sequence again.
- **`count` above the maximum**: `OUT_OF_RANGE`.
- **A malformed `from` or `count`** (not a non-negative / positive integer): `INVALID_REQUEST`.

**Response (data)** - the same `MTConnectStreams` shape `/current` uses, with only the `DeviceStream`s that have observations in the range (none, when empty). Its `nextSequence` is the sequence right after the last observation returned, so a client that asked for `count` observations continues where the page ended.

**Response (error)** - `200` (errors are signalled by the XML root element, like every other response here, not by the HTTP status), `Content-Type: application/xml`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<MTConnectError xmlns="urn:mtconnect.org:MTConnectError:1.7">
  <Header creationTime="2000-01-01T00:00:00.000Z" sender="HYDRA-UMC-MTCONNECT-ADAPTER" instanceId="1234567890" version="X.Y.Z" bufferSize="10000"/>
  <Errors>
    <Error errorCode="OUT_OF_RANGE">requested sequence 0 is older than this agent's retained buffer (firstSequence=1, instanceId=1234567890) - resynchronize from firstSequence</Error>
  </Errors>
</MTConnectError>
```

### Streaming: `GET /sample?interval=<ms>`

With `interval` the answer is a `multipart/x-mixed-replace` stream (boundary `hydra_umc_mtconnect_boundary`) that stays open. Each part is a `MTConnectStreams` document with the observations since the previous part, starting at `from` (or `firstSequence`), at most `count` per part; a part with none is the heartbeat. The stream ends when the client closes it, or when the position it continues from has left the buffer (ask again from `firstSequence`). `interval` is in milliseconds, at least `MTCONNECT_MIN_STREAM_INTERVAL_MS` (default 100); a malformed one is `INVALID_REQUEST` and one above 2147483647 `OUT_OF_RANGE`. At most `MTCONNECT_MAX_STREAMS` (default 8) streams are open at once; one more gets `503`. `from` and `count` are checked before the stream starts, so they answer with the ordinary error document.

---

## Conditions

A `CONDITION` DataItem is served in a `<Condition>` block, one element per observation: `Normal`, `Warning`, `Fault` or `Unavailable`, carrying `dataItemId`, `timestamp`, `sequence`, the DataItem `type` and, when the source gave them, `nativeCode` and the message as text. A reader reports one with `category: "CONDITION"`, a `value` that is the level (any case) and an optional `message` and `nativeCode`; a level that is none of the four is `UNAVAILABLE`. A change of level, message or code is a new observation, a repetition is not. `Unavailable` carries no text.

## Errors

`GET /sample` reports its protocol-level errors as an `MTConnectError` document (see above) - `OUT_OF_RANGE` and `INVALID_REQUEST`; the per-device routes add `NO_DEVICE`. The HTTP status of such a document is `200`, as it always was. With `HYDRA_UMC_MTCONNECT_HTTP_ERRORS=1` it is `400` (`INVALID_REQUEST`, `OUT_OF_RANGE`) or `404` (`NO_DEVICE`) and the body is the same document, which is what clients that follow the status code expect. Any other path (not `/probe`, `/current` or `/sample`) returns Express's default `404`. The response never announces the framework (`X-Powered-By` is off).

## SHDR input

With `HYDRA_UMC_MTCONNECT_MQTT_SOURCE` set to `host:port` (or only a port) and neither `HYDRA_UMC_SERVER_URL` nor an SHDR source, the machine source is the MQTT broker: the adapter subscribes to one topic (`HYDRA_UMC_MTCONNECT_MQTT_TOPIC`, default `hydra/bridges/printer3d/execution`, no wildcard) that HYDRA-UMC-BRIDGE-PRINTER3D publishes as `{"execution": "ACTIVE", "state": "RUNNING", "observed_at": <ms>}`, and reports `execution` from it and `avail` as `AVAILABLE` while the value is fresh. A message that is not that, or whose `execution` is not an MTConnect Execution value, is dropped. With nothing received, a lost connection, or a value older than `HYDRA_UMC_MTCONNECT_MQTT_STALE_MS` (default 30000; the time in the message counts, so a retained old value is not believed) every DataItem is `UNAVAILABLE` with `SOURCE_UNAVAILABLE`. The account is `HYDRA_UMC_MTCONNECT_MQTT_USERNAME` with its password in the file `HYDRA_UMC_MTCONNECT_MQTT_PASSWORD_FILE`. It is off unless the source is set, and the adapter only subscribes: it never publishes to the broker.

With `HYDRA_UMC_MTCONNECT_SHDR_SOURCE` set to `host:port` (or only a port, meaning this machine) and no `HYDRA_UMC_SERVER_URL`, the machine source is another adapter's SHDR stream, for example the one `HYDRA-UMC-BRIDGE-CNC` serves. The reader keeps one TCP connection, remembers the latest value of the DataItems this agent declares (`execution` and `avail`; the other items of the stream are ignored), sends `* PING` every 10 s and answers `* PING` with `* PONG`, and sends nothing else. A source that says nothing for two heartbeats (or twice what its `* PONG` announces, when longer) is dropped and its values are forgotten, so a pulled cable does not leave the last values looking live; `HYDRA_UMC_MTCONNECT_SHDR_HEARTBEAT_MS` changes the interval and `0` turns the check off. While the connection is down, or before the source has said anything, every DataItem is `UNAVAILABLE` with the error code `SOURCE_UNAVAILABLE`; the reader reconnects on the next poll.

The `execution` values of the source are passed on word for word. In particular `STOPPED` (the machine waits for its operator to reset it) stays `STOPPED`: it is neither `READY` nor a pause (`INTERRUPTED`, `FEED_HOLD`), and the adapter never turns it into either.

### DataItems of a CNC

With `HYDRA_UMC_MTCONNECT_CNC_ITEMS=1` the device also declares `estop` (EVENT `EMERGENCY_STOP`), `door` (EVENT `DOOR_STATE`), `spindle_speed` (SAMPLE `SPINDLE_SPEED`, `REVOLUTION/MINUTE`), `path_feedrate` (SAMPLE `PATH_FEEDRATE`, `MILLIMETER/SECOND`; the bridge reports mm/min and the reader converts) and `system` (CONDITION `SYSTEM`), and the SHDR source reader keeps them from the stream. A condition line is `time|id|LEVEL|nativeCode|||message` (a pipe in the message is written `\|`); a sample the bridge does not know arrives as `UNAVAILABLE` and stays unavailable. Without the variable none of this is declared and the reader keeps only `execution` and `avail`.

## SHDR output

With `HYDRA_UMC_MTCONNECT_SHDR_PORT` set to a port, the adapter also listens for TCP connections speaking SHDR, the adapter-side protocol of an MTConnect agent (for example cppagent, whose `Adapters` entry points at this host and port). The address defaults to `127.0.0.1`; `HYDRA_UMC_MTCONNECT_SHDR_HOST` changes it. At most 16 clients are served.

- On connect: `* shdrVersion: 2`, `* device: HydraNode_1`, then one line per DataItem with its latest value.
- Afterwards: one line per recorded change, the same observations `/current` and `/sample` serve. The source is polled every `POLL_INTERVAL_MS` (at least 100 ms).
- Line format: `time|dataItemId|value` with an ISO 8601 UTC time; a value that is `UNAVAILABLE` stays `UNAVAILABLE`. A condition is `time|id|LEVEL|nativeCode|||message` (`LEVEL` is NORMAL, WARNING or FAULT) or `time|id|UNAVAILABLE||||`. A pipe in a value is written `\|` and a line break becomes a space.
- Read only: the single line a client can send is `* PING`, answered with `* PONG <milliseconds>`; every other line is ignored and cannot change a value.

## PartCount, Program and the fault conditions

Both are off until their address is set, and both serve the single device `HydraNode_1`.

- `HYDRA_UMC_MTCONNECT_JOBS_URL` (and `HYDRA_UMC_MTCONNECT_JOBS_TOKEN`): the adapter reads `GET /jobs` of HYDRA-UMC-JOB-DISPATCHER on every read of the source. `part_count` (`PartCount`) is the number of jobs with status `done`; `program` (`Program`) is the id of the newest job with status `assigned`, and UNAVAILABLE when there is none.
- `HYDRA_UMC_MTCONNECT_FAULTS_URL` (and `HYDRA_UMC_MTCONNECT_FAULTS_TOKEN`): the adapter reads a JSON document `{"faults": [{"robot_id", "component", "error_code", "detail", "at_utc", "severity", "active"}]}`. `severity` (`fault` or `warning`) and `active` (`false` to skip an entry) are optional; without `severity` the codes `ESTOP_ACTIVE`, `OUT_OF_RANGE`, `TOOL_INCOMPATIBLE` and `GRIP_LOST_SEAL` are Fault and every other code Warning. A component whose name contains `urtc` feeds the condition `urtc_condition`, every other one `mcu_condition`. No service of the ecosystem publishes this document yet; the adapter consumes it from whatever produces it.
- `HYDRA_UMC_MTCONNECT_SERVER_FAULTS=1` (off by default; needs `HYDRA_UMC_SERVER_URL`): the same two conditions from the faults that HYDRA-UMC-SERVER keeps, read with `GET /api/faults?active=1` and the identity the adapter already uses for the roster (`HYDRA_UMC_SERVER_TOKEN`, or `HYDRA_UMC_SERVER_USER` and `HYDRA_UMC_SERVER_PASSWORD`, logging in again when the session ends). The server must have its fault feed on (`HYDRA_UMC_FAULT_FEED=1`). Each active `fault-event/1` is a fault of the component named by its `source`: severity `warning` is a Warning, `error` and `critical` are a Fault, `info` is not a fault and is left out; a source that contains `urtc` feeds `urtc_condition`, every other one `mcu_condition`. A server that refuses or does not answer turns only the two conditions UNAVAILABLE. It cannot be set together with `HYDRA_UMC_MTCONNECT_FAULTS_URL` (both feed the same conditions) and it serves the single device HydraNode_1.

A source that answers with an error or cannot be reached turns only its own DataItems UNAVAILABLE; the rest of the device is served as before. With `HYDRA_UMC_MTCONNECT_DEVICE_PER_ROBOT=1` the adapter refuses to start with either address set.
