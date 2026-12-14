import math

def measure(results,relevant,k):
    """Rank chunks but judge document IDs. Duplicate relevant docs earn credit once."""
    relevant=set(relevant); seen=set(); gains=[]
    if not relevant or k<1: raise ValueError('Invalid labels or k')
    for row in results[:k]:
        d=row['doc_id']; gains.append(int(d in relevant and d not in seen)); seen.add(d)
    hits=sum(gains); dcg=sum(g/math.log2(i+2) for i,g in enumerate(gains))
    ideal=sum(1/math.log2(i+2) for i in range(min(len(relevant),k)))
    return {'precision':hits/k,'recall':hits/len(relevant),'hit_rate':float(hits>0),'mrr':next((1/(i+1) for i,g in enumerate(gains) if g),0.),'ndcg':dcg/ideal}
