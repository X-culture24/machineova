import 'package:flutter/material.dart';

import '../api/client.dart';
import '../api/models.dart';
import '../terms.dart';
import '../theme.dart';
import '../widgets/common.dart';

/// Events for owners, admins and event managers: create an event, close or
/// reopen it, and choose who can check people in at it. Needs a connection.
class EventsManageScreen extends StatefulWidget {
  const EventsManageScreen({super.key});
  @override
  State<EventsManageScreen> createState() => _EventsManageScreenState();
}

class _EventsManageScreenState extends State<EventsManageScreen> {
  late Future<List<EventItem>> _future = _load();

  Future<List<EventItem>> _load() async {
    final items = await api.events();
    // Newest first, as created.
    items.sort((a, b) => (b.createdAt ?? DateTime(0)).compareTo(a.createdAt ?? DateTime(0)));
    return items;
  }

  void _reload() => setState(() => _future = _load());

  void _say(String text, {bool error = false}) => ScaffoldMessenger.of(context)
      .showSnackBar(SnackBar(content: Text(text), backgroundColor: error ? AppColors.red : null));

  Future<void> _create() async {
    final created = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => const _NewEventSheet(),
    );
    if (created == true) {
      _say('Event created');
      _reload();
    }
  }

  Future<void> _toggle(EventItem e) async {
    final closing = e.active;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(closing ? 'Close ${e.name}?' : 'Reopen ${e.name}?'),
        content: Text(closing
            ? 'No one can check people in at a closed event. You can reopen it later.'
            : 'People given access can check people in again.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(closing ? 'Close event' : 'Reopen')),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await api.setEventActive(e.id, !closing);
      _say(closing ? 'Event closed' : 'Event reopened');
      _reload();
    } catch (err) {
      _say(errorText(err), error: true);
    }
  }

  Future<void> _access(EventItem e) async {
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => _AccessSheet(event: e),
    );
    if (saved == true) {
      _say('Access saved');
      _reload();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text('${terms.event}s')),
      floatingActionButton: FloatingActionButton.extended(
        key: const Key('new-event'),
        onPressed: _create,
        icon: const Icon(Icons.add),
        label: const Text('New event'),
      ),
      body: RefreshIndicator(
        onRefresh: () async => _reload(),
        child: FutureBuilder<List<EventItem>>(
          future: _future,
          builder: (context, snap) {
            if (snap.hasError) {
              return ListView(padding: const EdgeInsets.all(16), children: [
                Notice(errorText(snap.error!), fg: AppColors.red, bg: AppColors.redSoft, icon: Icons.wifi_off),
              ]);
            }
            if (!snap.hasData) return const Center(child: CircularProgressIndicator());
            final items = snap.data!;
            if (items.isEmpty) {
              return ListView(
                  padding: const EdgeInsets.all(16),
                  children: const [EmptyNote('No events yet. Create the first one.')]);
            }
            return ListView.separated(
              padding: const EdgeInsets.fromLTRB(12, 12, 12, 96),
              itemCount: items.length,
              separatorBuilder: (_, __) => const SizedBox(height: 8),
              itemBuilder: (_, i) {
                final e = items[i];
                return Card(
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(14, 12, 8, 8),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        Expanded(
                            child: Text(e.name, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15))),
                        Chip(
                          label: Text(e.active ? 'Open' : 'Closed'),
                          backgroundColor: e.active ? AppColors.tealSoft : null,
                          visualDensity: VisualDensity.compact,
                        ),
                      ]),
                      Text(
                        [if (e.venue.isNotEmpty) e.venue, if (e.startsAt != null) fmtDateTime(e.startsAt!)].join(' · '),
                        style: const TextStyle(color: AppColors.muted, fontSize: 12),
                      ),
                      Text('${fmtNum(e.checkins)} checked in',
                          style: const TextStyle(color: AppColors.muted, fontSize: 12)),
                      Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                        TextButton.icon(
                            onPressed: () => _access(e),
                            icon: const Icon(Icons.group_add_outlined),
                            label: const Text('Access')),
                        TextButton.icon(
                          onPressed: () => _toggle(e),
                          icon: Icon(e.active ? Icons.lock_outline : Icons.lock_open),
                          label: Text(e.active ? 'Close' : 'Reopen'),
                          style: TextButton.styleFrom(foregroundColor: e.active ? AppColors.red : AppColors.teal),
                        ),
                      ]),
                    ]),
                  ),
                );
              },
            );
          },
        ),
      ),
    );
  }
}

class _NewEventSheet extends StatefulWidget {
  const _NewEventSheet();
  @override
  State<_NewEventSheet> createState() => _NewEventSheetState();
}

class _NewEventSheetState extends State<_NewEventSheet> {
  final _name = TextEditingController();
  final _venue = TextEditingController();
  DateTime _starts = DateTime.now();
  bool _busy = false;
  String? _error;

  Future<void> _pickDate() async {
    final d = await showDatePicker(
        context: context,
        initialDate: _starts,
        firstDate: DateTime.now().subtract(const Duration(days: 30)),
        lastDate: DateTime.now().add(const Duration(days: 365)));
    if (d == null || !mounted) return;
    final t = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(_starts));
    setState(() => _starts = DateTime(d.year, d.month, d.day, t?.hour ?? _starts.hour, t?.minute ?? _starts.minute));
  }

  Future<void> _save() async {
    if (_name.text.trim().isEmpty) {
      setState(() => _error = 'Give the event a name');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await api.createEvent(name: _name.text.trim(), venue: _venue.text.trim(), startsAt: _starts);
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      setState(() {
        _busy = false;
        _error = errorText(e);
      });
    }
  }

  @override
  void dispose() {
    _name.dispose();
    _venue.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 0, 16, 16 + MediaQuery.of(context).viewInsets.bottom),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        const Text('New event', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 18)),
        const SizedBox(height: 12),
        TextField(
            key: const Key('event-name'),
            controller: _name,
            textCapitalization: TextCapitalization.sentences,
            decoration: const InputDecoration(labelText: 'Event name')),
        const SizedBox(height: 10),
        TextField(
            controller: _venue,
            textCapitalization: TextCapitalization.words,
            decoration: const InputDecoration(labelText: 'Venue (optional)')),
        const SizedBox(height: 10),
        OutlinedButton.icon(
            onPressed: _pickDate, icon: const Icon(Icons.event), label: Text('Starts ${fmtDateTime(_starts)}')),
        if (_error != null) ...[
          const SizedBox(height: 10),
          Text(_error!, style: const TextStyle(color: AppColors.red)),
        ],
        const SizedBox(height: 14),
        FilledButton(
            key: const Key('create-event'),
            onPressed: _busy ? null : _save,
            child: Text(_busy ? 'Creating…' : 'Create event')),
        const SizedBox(height: 4),
        const Text('Area, participant list and other settings are on the website.',
            textAlign: TextAlign.center, style: TextStyle(color: AppColors.muted, fontSize: 12)),
      ]),
    );
  }
}

/// Who can check people in at the event (owners and admins always can).
class _AccessSheet extends StatefulWidget {
  final EventItem event;
  const _AccessSheet({required this.event});
  @override
  State<_AccessSheet> createState() => _AccessSheetState();
}

class _AccessSheetState extends State<_AccessSheet> {
  List<TeamMember>? _team;
  final Set<String> _chosen = {};
  String? _error;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final results = await Future.wait([api.team(), api.eventAssigned(widget.event.id)]);
      final team = results[0]
          .where((m) => m.active && m.role != 'owner' && m.role != 'admin' && m.role != 'viewer')
          .toList()
        ..sort((a, b) => a.name.toLowerCase().compareTo(b.name.toLowerCase()));
      setState(() {
        _team = team;
        _chosen.addAll(results[1].map((m) => m.id));
      });
    } catch (e) {
      setState(() => _error = errorText(e));
    }
  }

  Future<void> _save() async {
    setState(() => _busy = true);
    try {
      await api.setEventAssignments(widget.event.id, _chosen.toList());
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      setState(() {
        _busy = false;
        _error = errorText(e);
      });
    }
  }

  String _roleName(String r) =>
      const {'event_manager': 'Event manager', 'checker': 'Check-in only', 'member': 'Member'}[r] ?? r;

  @override
  Widget build(BuildContext context) {
    final team = _team;
    return SafeArea(
      child: SizedBox(
        height: MediaQuery.of(context).size.height * .7,
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 4),
            child: Text('Who can check in at ${widget.event.name}',
                style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
          ),
          const Padding(
            padding: EdgeInsets.fromLTRB(16, 0, 16, 8),
            child: Text('Owners and admins always can.', style: TextStyle(color: AppColors.muted, fontSize: 12)),
          ),
          if (_error != null)
            Padding(
                padding: const EdgeInsets.all(16), child: Text(_error!, style: const TextStyle(color: AppColors.red))),
          Expanded(
            child: team == null
                ? (_error == null ? const Center(child: CircularProgressIndicator()) : const SizedBox())
                : ListView(children: [
                    for (final m in team)
                      CheckboxListTile(
                        value: _chosen.contains(m.id),
                        onChanged: (v) => setState(() => v == true ? _chosen.add(m.id) : _chosen.remove(m.id)),
                        title: Text(m.name),
                        subtitle: Text('${_roleName(m.role)} · ${m.email}'),
                      ),
                  ]),
          ),
          Padding(
            padding: const EdgeInsets.all(16),
            child: FilledButton(
                onPressed: _busy || team == null ? null : _save, child: Text(_busy ? 'Saving…' : 'Save access')),
          ),
        ]),
      ),
    );
  }
}
