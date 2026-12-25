"""WORLD source-discovery candidate layer. No authentication or admission.
Caller supplies claim-scoped metadata from permitted snapshots. No IO/network.
"""
from dataclasses import dataclass
from datetime import datetime, timezone
from itertools import combinations
from collections import defaultdict
import re

@dataclass(frozen=True)
class Record:
    record_id: str
    claim_id: str
    observed_at: str
    publisher: str
    issuer: str = ''
    document_id: str = ''
    version: str = ''
    digest: str = ''  # SHA256 of exact document bytes, not normalized text
    upstream_ids: tuple = ()  # explicit attribution for THIS claim, not generic links


def utc(value):
    d = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if d.tzinfo is None or d.utcoffset() is None:
        raise ValueError('timezone required')
    return d.astimezone(timezone.utc)


def discover(records, cutoff):
    """Enumerate candidate dependence and missing evidence. Never assert independence.
    Clock values, attribution and digests are caller declarations, not verified.
    Input records are immutable snapshots; use unique IDs per claim and version.
    """
    cutoff = utc(cutoff)
    visible, excluded, seen = {}, [], set()
    for r in records:
        if not all(isinstance(x, str) and x.strip() for x in (r.record_id,r.claim_id,r.publisher)):
            raise ValueError('missing identity')
        if r.record_id in seen:
            raise ValueError('duplicate snapshot ID')
        seen.add(r.record_id)
        if r.digest and not re.fullmatch('[0-9a-f]{64}', r.digest):
            raise ValueError('invalid SHA256')
        if utc(r.observed_at) > cutoff:
            excluded.append(r.record_id)
        else:
            visible[r.record_id] = r
    groups = defaultdict(list)
    graph = defaultdict(set)
    unresolved = set()
    for rid,r in visible.items():
        groups[r.claim_id].append(rid)
        for target in r.upstream_ids:
            if target == rid:
                unresolved.add((rid,target,'SELF_REFERENCE'))
            elif target not in visible:
                unresolved.add((rid,target,'TARGET_NOT_VISIBLE'))
            elif visible[target].claim_id != r.claim_id:
                unresolved.add((rid,target,'CLAIM_SCOPE_MISMATCH'))
            else:
                graph[rid].add(target)
    def ancestry(start):
        visited, stack = set(), list(graph[start])
        while stack:
            v = stack.pop()
            if v not in visited:
                visited.add(v)
                stack.extend(graph[v] - visited)
        return visited
    reach = {r: ancestry(r) for r in sorted(visible)}
    cyclic = sorted(r for r in reach if r in reach[r])
    pairs = []
    for claim, ids in sorted(groups.items()):
        for a,b in combinations(sorted(ids),2):
            x,y = visible[a],visible[b]
            reasons=[]
            if x.digest and x.digest == y.digest:
                reasons.append('DECLARED_EXACT_BYTES_MATCH')
            kx,ky = (x.issuer,x.document_id,x.version),(y.issuer,y.document_id,y.version)
            if all(kx) and kx == ky:
                reasons.append('DECLARED_SAME_ISSUER_DOCUMENT_VERSION')
            if x.issuer and x.document_id and (x.issuer,x.document_id)==(y.issuer,y.document_id) and x.version and y.version and x.version!=y.version:
                reasons.append('SAME_DOCUMENT_DIFFERENT_VERSION')
            if a in reach[b] or b in reach[a]:
                reasons.append('DECLARED_UPSTREAM_PATH')
            common = sorted((reach[a] & reach[b]) - {a,b})
            if common:
                reasons.append('DECLARED_SHARED_ANCESTOR')
            if x.publisher == y.publisher:
                reasons.append('SAME_PUBLISHER_ONLY')
            # Conflicting digests on the same version require investigation.
            conflict = all(kx) and kx==ky and bool(x.digest and y.digest and x.digest!=y.digest)
            if conflict:
                reasons.append('SAME_VERSION_DIGEST_CONFLICT')
            pairs.append({'claim_id':claim,'a':a,'b':b,'reasons':reasons,
                          'shared_candidate_ancestors':common,
                          'status':'DEPENDENCY_CANDIDATE' if reasons else 'UNKNOWN',
                          'version_conflict':bool(conflict),'independence_verified':False})
    return {'pairs':pairs,'unresolved_attributions':[list(x) for x in sorted(unresolved)],
            'cyclic_attributions':cyclic,'excluded_after_cutoff':sorted(excluded),
            'admitted_signals':0,'authenticated':False,'independence_verified':False}
